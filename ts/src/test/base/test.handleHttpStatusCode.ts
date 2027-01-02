// AUTO_TRANSPILE_ENABLED

import assert from 'assert';
import ccxt from '../../../ccxt.js';

function testHandleHttpStatusCode () {
    const exchange = new ccxt.Exchange ({ 'id': 'sampleexchange' });
    // Mapped statuses must throw; written with literal ints because C#/Java declare handleHttpStatusCode(int code, ...)
    let caught = false;
    try {
        exchange.handleHttpStatusCode (429, 'reason', 'url', 'GET', 'body');
    } catch (error) {
        caught = true;
    }
    assert (caught, 'status 429 should have thrown');
    caught = false;
    try {
        exchange.handleHttpStatusCode (418, 'reason', 'url', 'GET', 'body');
    } catch (error) {
        caught = true;
    }
    assert (caught, 'status 418 should have thrown');
    caught = false;
    try {
        exchange.handleHttpStatusCode (401, 'reason', 'url', 'GET', 'body');
    } catch (error) {
        caught = true;
    }
    assert (caught, 'status 401 should have thrown');
    caught = false;
    try {
        exchange.handleHttpStatusCode (408, 'reason', 'url', 'GET', 'body');
    } catch (error) {
        caught = true;
    }
    assert (caught, 'status 408 should have thrown');
    caught = false;
    try {
        exchange.handleHttpStatusCode (500, 'reason', 'url', 'GET', 'body');
    } catch (error) {
        caught = true;
    }
    assert (caught, 'status 500 should have thrown');
    caught = false;
    try {
        exchange.handleHttpStatusCode (422, 'reason', 'url', 'GET', 'body');
    } catch (error) {
        caught = true;
    }
    assert (caught, 'status 422 should have thrown');
    // Unmapped and success statuses must not throw
    exchange.handleHttpStatusCode (402, 'reason', 'url', 'GET', 'body');
    exchange.handleHttpStatusCode (406, 'reason', 'url', 'GET', 'body');
    exchange.handleHttpStatusCode (412, 'reason', 'url', 'GET', 'body');
    exchange.handleHttpStatusCode (413, 'reason', 'url', 'GET', 'body');
    exchange.handleHttpStatusCode (505, 'reason', 'url', 'GET', 'body');
    exchange.handleHttpStatusCode (524, 'reason', 'url', 'GET', 'body');
    exchange.handleHttpStatusCode (200, 'OK', 'url', 'GET', 'body');
    exchange.handleHttpStatusCode (201, 'Created', 'url', 'GET', 'body');
    // Base handleErrors stub returns undefined on uncovered status without throwing
    const skip = exchange.handleErrors (406, 'Not Acceptable', 'url', 'GET', {}, '{"success":false}', { 'success': false }, {}, undefined);
    assert (skip === undefined, 'the base handleErrors stub should return undefined');
    exchange.handleHttpStatusCode (406, 'Not Acceptable', 'url', 'GET', '{"success":false}');
}

export default testHandleHttpStatusCode;
