import assert from 'assert';
import { AuthenticationError } from '../../../base/errors.js';
import ccxt from '../../../../ccxt.js';
import { setupWsMockTransport, getWsSentMessages, injectWsMessage } from '../../../test/tests.helpers.js';

// Native TS regression test for concurrent LBank logins (issue #29393).
async function testLbankSingleFlightWiring () {
    const exchange = new ccxt.pro.lbank ({ 'enableRateLimit': false });
    await assert.rejects (exchange.authenticate (), AuthenticationError);
    exchange.apiKey = 'test-key';
    exchange.secret = 'test-secret';
    const url = exchange.urls['api']['privateV3'];
    setupWsMockTransport (exchange, url);
    const client = exchange.client (url);
    for (const count of [ 1, 5 ]) {
        const pending = Array.from ({ length: count }, () => exchange.authenticate ());
        const rejected = pending.map ((promise) => assert.rejects (promise, AuthenticationError));
        await new Promise ((resolve) => setTimeout (resolve, 10));
        assert.strictEqual (getWsSentMessages (exchange, url).length, 1);
        injectWsMessage (exchange, url, { op: 'login', data: { code: 1000001 } });
        await Promise.all (rejected);
        assert (!('authenticated' in client.subscriptions));
        assert (!('authenticated' in client.futures));
        assert (!('authenticated' in client.rejections));
        getWsSentMessages (exchange, url).length = 0;
    }
    const successfulLogins = Array.from ({ length: 5 }, () => exchange.authenticate ());
    await new Promise ((resolve) => setTimeout (resolve, 10));
    const frames = getWsSentMessages (exchange, url);
    assert.strictEqual (frames.length, 1);
    assert.strictEqual (frames[0].op, 'login');
    injectWsMessage (exchange, url, { op: 'login', data: { code: 200 } });
    assert ((await Promise.all (successfulLogins)).every (Boolean));
    assert (await exchange.authenticate ());
    assert.strictEqual (frames.length, 1);
    await exchange.close ();
}

export default testLbankSingleFlightWiring;
