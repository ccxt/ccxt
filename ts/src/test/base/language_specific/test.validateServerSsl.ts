// NO_AUTO_TRANSPILE
// @ts-nocheck

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import ccxt from '../../../../ccxt.js';

function findSslServerScript () {
    let dir = path.dirname (fileURLToPath (import.meta.url));
    for (let i = 0; i < 10; i++) {
        const candidate = path.join (dir, 'ts', 'src', 'test', 'static', 'ssl-server', 'server.cjs');
        if (fs.existsSync (candidate)) {
            return candidate;
        }
        dir = path.dirname (dir);
    }
    throw new Error ('ts/src/test/static/ssl-server/server.cjs not found');
}

async function startSslServer () {
    const child = spawn (process.execPath, [ findSslServerScript () ], { 'stdio': [ 'pipe', 'pipe', 'inherit' ] });
    const port = await new Promise ((resolve, reject) => {
        let buffer = '';
        child.stdout.on ('data', (chunk) => {
            buffer += chunk.toString ();
            const newline = buffer.indexOf ('\n');
            if (newline >= 0) {
                resolve (parseInt (buffer.slice (0, newline).trim ()));
            }
        });
        child.once ('error', reject);
        child.once ('exit', (code) => reject (new Error ('ssl test server exited with code ' + code)));
    });
    return { child, port };
}

async function connectWs (exchange, url) {
    const received = new Promise ((resolve, reject) => {
        exchange.handleMessage = (_wsClient, msg) => resolve (msg);
        exchange.onError = (_wsClient, error) => reject (error);
    });
    const client = exchange.client (url);
    client.connect ().catch (() => {});
    const message = await received;
    await client.close ();
    return message;
}

export default async function testValidateServerSsl () {
    const { child, port } = await startSslServer ();
    const restUrl = 'https://127.0.0.1:' + port + '/ping';
    const wsUrl = 'wss://127.0.0.1:' + port + '/ws';
    try {
        const strict = new ccxt.Exchange ({ 'id': 'ssltest', 'timeout': 5000 });
        assert.strictEqual (strict.validateServerSsl, true);
        await assert.rejects (strict.fetch (restUrl), 'REST must fail against an invalid certificate by default');
        await assert.rejects (connectWs (strict, wsUrl), 'WS must fail against an invalid certificate by default');
        await strict.close ();
        const lax = new ccxt.Exchange ({ 'id': 'ssltest', 'timeout': 5000, 'validateServerSsl': false });
        assert.deepStrictEqual (await lax.fetch (restUrl), { 'ok': true });
        assert.deepStrictEqual (await connectWs (lax, wsUrl), { 'ok': true });
        await lax.close ();
    } finally {
        child.stdin.end ();
        child.kill ();
    }
}
