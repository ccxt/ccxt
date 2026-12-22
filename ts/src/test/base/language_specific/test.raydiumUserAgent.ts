// NO_AUTO_TRANSPILE

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import raydium from '../../../raydium.js';

export default async function testRaydiumUserAgent () {
    const agents: string[] = [];
    const server = createServer ((request, response) => {
        agents.push (request.headers['user-agent'] || '');
        response.writeHead (200, { 'Content-Type': 'application/json' });
        response.end ('{"jsonrpc":"2.0","result":"ok","id":1}');
    });
    server.listen (0, '127.0.0.1');
    await once (server, 'listening');
    const address = server.address ();
    assert (address && typeof address !== 'string');
    const url = 'http://127.0.0.1:' + address.port;
    const defaults = new raydium ({ 'urls': { 'api': { 'rpc': url, 'apiV3': url } }, 'enableRateLimit': false });
    const custom = new raydium ({ 'urls': { 'api': { 'rpc': url } }, 'enableRateLimit': false, 'headers': { 'User-Agent': 'custom-client/2.0' } });
    const option = new raydium ({ 'urls': { 'api': { 'rpc': url } }, 'enableRateLimit': false, 'options': { 'headers': { 'User-Agent': 'option-client/1.0' } } });
    const both = new raydium ({ 'urls': { 'api': { 'rpc': url } }, 'enableRateLimit': false, 'headers': { 'user-agent': 'header-client/1.0' }, 'options': { 'headers': { 'User-Agent': 'option-client/1.0' } } });
    const agent = new raydium ({ 'urls': { 'api': { 'rpc': url } }, 'enableRateLimit': false, 'userAgent': 'mine/1.0' });
    const headerAndAgent = new raydium ({ 'urls': { 'api': { 'rpc': url } }, 'enableRateLimit': false, 'userAgent': 'mine/1.0', 'headers': { 'user-agent': 'header-wins/1.0' } });
    const objectAgent = new raydium ({ 'urls': { 'api': { 'rpc': url } }, 'enableRateLimit': false });
    objectAgent.userAgent = { 'User-Agent': 'object/1.0' };
    const disabled = new raydium ({ 'urls': { 'api': { 'rpc': url } }, 'enableRateLimit': false });
    disabled.userAgent = false;
    try {
        assert.equal (defaults.options['headers']['User-Agent'], 'ccxt-raydium/1.0');
        await defaults.rpcPublicPost ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'getHealth' });
        await defaults.apiV3PublicGetMainInfo ();
        await custom.rpcPublicPost ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'getHealth' });
        await option.rpcPublicPost ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'getHealth' });
        option.options['headers']['User-Agent'] = 'updated-client/1.0';
        await option.rpcPublicPost ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'getHealth' });
        await both.rpcPublicPost ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'getHealth' });
        await agent.rpcPublicPost ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'getHealth' });
        await headerAndAgent.rpcPublicPost ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'getHealth' });
        await objectAgent.rpcPublicPost ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'getHealth' });
        await disabled.rpcPublicPost ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'getHealth' });
        assert.deepStrictEqual (agents.slice (0, 9), [ 'ccxt-raydium/1.0', 'ccxt-raydium/1.0', 'custom-client/2.0', 'option-client/1.0', 'updated-client/1.0', 'header-client/1.0', 'mine/1.0', 'header-wins/1.0', 'object/1.0' ]);
        assert.notEqual (agents[9], 'ccxt-raydium/1.0');
    } finally {
        await defaults.fetchDispatcher?.destroy ();
        await custom.fetchDispatcher?.destroy ();
        await option.fetchDispatcher?.destroy ();
        await both.fetchDispatcher?.destroy ();
        await agent.fetchDispatcher?.destroy ();
        await headerAndAgent.fetchDispatcher?.destroy ();
        await objectAgent.fetchDispatcher?.destroy ();
        await disabled.fetchDispatcher?.destroy ();
        server.close ();
    }
}
