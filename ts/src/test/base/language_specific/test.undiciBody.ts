// NO_AUTO_TRANSPILE

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import Exchange from '../../../base/Exchange.js';
import { NetworkError, RequestTimeout } from '../../../base/errors.js';

export default async function testUndiciBody () {
    const compressed = gzipSync ('{"ok":true}');
    const server = createServer ((req, res) => {
        res.writeHead (200, { 'Content-Encoding': 'gzip', 'Content-Length': compressed.length });
        if (req.url === '/complete') {
            res.end (compressed);
            return;
        }
        res.write (compressed.subarray (0, 10));
        if (req.url === '/reset') {
            setTimeout (() => res.destroy (), 50);
        }
        // /stall sends the headers and first bytes, then waits for the client to abort.
    });
    server.listen (0, '127.0.0.1');
    await once (server, 'listening');
    const exchange = new Exchange ({ 'id': 'local', 'timeout': 1000 });
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    try {
        const address = server.address ();
        assert (address && typeof address !== 'string');
        const url = 'http://127.0.0.1:' + address.port;
        const deadline = new Promise<never> ((resolve, reject) => {
            watchdog = setTimeout (() => reject (new Error ('response body did not settle')), 5000);
        });
        await assert.rejects (Promise.race ([ exchange.fetch (url + '/reset'), deadline ]), (error) => {
            return error instanceof NetworkError && !(error instanceof RequestTimeout);
        });
        await assert.rejects (Promise.race ([ exchange.fetch (url + '/stall'), deadline ]), RequestTimeout);
        assert.deepStrictEqual (await exchange.fetch (url + '/complete'), { 'ok': true });
        const parserError = new TypeError ('parser');
        exchange.handleErrors = () => {
            throw parserError;
        };
        await assert.rejects (exchange.fetch (url + '/complete'), (error) => error === parserError);
    } finally {
        clearTimeout (watchdog);
        await exchange.fetchDispatcher?.destroy ();
        server.close ();
    }
}
