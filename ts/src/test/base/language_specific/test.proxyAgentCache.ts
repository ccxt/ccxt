// NO_AUTO_TRANSPILE
// @ts-nocheck

import assert from 'assert';
import ccxt from '../../../../ccxt.js';

// Stub for optional *-proxy-agent dependencies.
class NodeStyleAgent {
    constructor (proxyUrl) {
        this.proxyUrl = proxyUrl;
    }
}

async function closeDispatcher (dispatcher) {
    if ((dispatcher !== undefined) && (typeof dispatcher.close === 'function') && !dispatcher.closed) {
        await dispatcher.close ();
    }
}

async function createExchange (config = {}) {
    const exchange = new ccxt.Exchange (Object.assign ({ 'id': 'proxytest' }, config));
    await exchange.loadFetchImplementation ();
    exchange.httpProxyAgentModule = { 'HttpProxyAgent': NodeStyleAgent };
    exchange.httpsProxyAgentModule = { 'HttpsProxyAgent': NodeStyleAgent };
    exchange.socksProxyAgentModule = { 'SocksProxyAgent': NodeStyleAgent };
    return exchange;
}

async function testSharedProxyUrl () {
    const cases = [
        { 'restKey': 'httpProxy', 'wsKey': 'wsProxy', 'url': 'http://127.0.0.1:8910' },
        { 'restKey': 'httpsProxy', 'wsKey': 'wssProxy', 'url': 'https://127.0.0.1:8911' },
        { 'restKey': 'socksProxy', 'wsKey': 'wsSocksProxy', 'url': 'socks5://127.0.0.1:8912' },
    ];
    for (const { restKey, wsKey, url } of cases) {
        const exchange = await createExchange ({ [restKey]: url, [wsKey]: url });
        const dispatcher = exchange.getFetchProxyDispatcher (url);
        try {
            const [ wsProxy, wssProxy, wsSocksProxy ] = exchange.checkWsProxySettings ();
            const agent = exchange.setProxyAgents (wsProxy, wssProxy, wsSocksProxy);
            assert.notStrictEqual (agent, dispatcher, `${wsKey} must get a node-style agent, not the REST dispatcher`);
            assert.strictEqual (exchange.getFetchProxyDispatcher (url), dispatcher, `creating ${wsKey} agent must not replace the REST dispatcher`);
            assert.strictEqual (dispatcher.closed, false, `creating ${wsKey} agent must not close the REST dispatcher`);
            assert.strictEqual (exchange.setProxyAgents (wsProxy, wssProxy, wsSocksProxy), agent, `reading ${restKey} dispatcher must not replace the WS agent`);
        } finally {
            await closeDispatcher (dispatcher);
            await exchange.close ();
        }
    }
}

async function testIndependentFifoCaps () {
    const exchange = await createExchange ();
    const maxSize = exchange.proxyDictionariesMaxSize;
    const restUrl = 'http://127.0.0.1:8920';
    const dispatcher = exchange.getFetchProxyDispatcher (restUrl);
    try {
        for (let i = 0; i < maxSize + 4; i++) {
            exchange.setProxyAgents (undefined, 'http://127.0.0.1:' + (9000 + i), undefined);
        }
        assert.strictEqual (Object.keys (exchange.proxyAgentDictionaries).length, maxSize, 'WS agent cache must stay capped at proxyDictionariesMaxSize');
        assert.strictEqual (exchange.proxyAgentDictionaries['http://127.0.0.1:9000'], undefined, 'oldest WS agent must be evicted FIFO');
        assert.strictEqual (Object.keys (exchange.proxyDictionaries).length, 1, 'rotating WS proxies must not evict REST dispatchers');
        assert.strictEqual (exchange.getFetchProxyDispatcher (restUrl), dispatcher, 'REST dispatcher must remain cached after WS cache eviction');
        assert.strictEqual (dispatcher.closed, false, 'REST dispatcher must remain open after WS cache eviction');

        const keptWsUrl = 'http://127.0.0.1:' + (9000 + maxSize + 3);
        const keptWsAgent = exchange.proxyAgentDictionaries[keptWsUrl];
        for (let i = 1; i <= maxSize; i++) {
            exchange.getFetchProxyDispatcher ('http://127.0.0.1:' + (8920 + i));
        }
        assert.strictEqual (Object.keys (exchange.proxyDictionaries).length, maxSize, 'REST dispatcher cache must stay capped at proxyDictionariesMaxSize');
        assert.strictEqual (dispatcher.closed, true, 'evicted REST dispatcher must be closed');
        assert.strictEqual (exchange.setProxyAgents (undefined, keptWsUrl, undefined), keptWsAgent, 'rotating REST proxies must not evict WS agents');
    } finally {
        for (const entry of Object.values (exchange.proxyDictionaries)) {
            await closeDispatcher (entry);
        }
        await closeDispatcher (dispatcher);
        await exchange.close ();
    }
}

async function testProxyAgentCache () {
    await testSharedProxyUrl ();
    await testIndependentFifoCaps ();
}

export default testProxyAgentCache;
