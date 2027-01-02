import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { capture, startForCapture, type Capture } from './capture.js';
import { FakeAlertsApi, SERVICE_KEY } from './fakeAlertsApi.js';
import { loadAlertsConfig } from '../../src/alerts/config.js';

// Off means the server that was there before: the same bytes for every kind of request, in both
// protocol eras, compared with answers recorded on the commit the alerts work started from.

const recorded: { analyticsOff: Capture, analyticsOn: Capture } = JSON.parse (fs.readFileSync (new URL ('fixtures/off.json', import.meta.url), 'utf8'));

for (const analytics of [ false, true ]) {
    const label = 'analytics ' + (analytics ? 'on' : 'off');
    const expected = analytics ? recorded.analyticsOn : recorded.analyticsOff;

    test ('O1: nothing set, ' + label + ': every answer is byte-identical to the one before alerts', async () => {
        assert.ok (Object.keys (expected).length >= 35);
        assert.deepEqual (await capture ({ analytics }), expected);
    });

    test ('O1: address and key set but every flag off, ' + label + ': byte-identical, and nothing reaches the alerts service', async () => {
        const api = await new FakeAlertsApi ().start ();
        try {
            const env = { 'ALERTS_API_URL': api.url, 'ALERTS_API_KEY': SERVICE_KEY, 'ALERTS_TOOLS': 'off', 'ALERTS_EVENTS': '', 'ALERTS_EVENTS_OPENAI': 'off' };
            assert.deepEqual (await capture ({ analytics, env }), expected);
            assert.deepEqual (api.requests, []);
        } finally {
            await api.stop ();
        }
    });
}

test ('O1: with the tools on, only the chart, the order book and the price board get a new address, and the thirteen tools keep their definitions', async () => {
    const list = async (env: Record<string, string>) => {
        const { server, close } = await startForCapture ({ 'analytics': false, env });
        const response = await fetch (server.url, { 'method': 'POST', 'headers': { 'content-type': 'application/json', 'accept': 'application/json, text/event-stream' }, 'body': JSON.stringify ({ 'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list', 'params': {} }) });
        const text = await response.text ();
        await close ();
        return JSON.parse (text.slice (text.indexOf ('{'))).result.tools;
    };
    const before = await list ({});
    const after = await list ({ 'ALERTS_TOOLS': 'on', 'ALERTS_API_URL': 'http://127.0.0.1:9', 'ALERTS_API_KEY': SERVICE_KEY, 'DEPLOYMENT_ENV': 'production' });
    const plain = (tools: any[]) => tools.map ((tool) => JSON.parse (JSON.stringify (tool).replace (/ui:\/\/ccxt\/(chart|orderbook|tickers)\.[0-9a-f]{12}/g, 'ui://ccxt/$1')));
    assert.equal (after.length, before.length + 10);
    assert.deepEqual (plain (after).slice (0, before.length), plain (before));
    const address = (tools: any[], name: string) => tools.find ((tool) => tool.name === name)._meta.ui.resourceUri;
    for (const name of [ 'show_chart', 'show_orderbook', 'show_tickers' ]) {
        assert.notEqual (address (after, name), address (before, name), name);
    }
});

test ('O1: a flag without its address or key, or with a bad one, stops start-up', () => {
    const good = { 'ALERTS_API_URL': 'https://alerts.example.com', 'ALERTS_API_KEY': SERVICE_KEY, 'DEPLOYMENT_ENV': 'staging' };
    assert.equal (loadAlertsConfig (good), undefined);
    for (const flag of [ 'ALERTS_TOOLS', 'ALERTS_EVENTS', 'ALERTS_EVENTS_OPENAI' ]) {
        assert.throws (() => loadAlertsConfig ({ [flag]: 'on', 'DEPLOYMENT_ENV': 'ci' }), /ALERTS_API_URL and ALERTS_API_KEY/);
        assert.throws (() => loadAlertsConfig ({ [flag]: 'on', ...good, 'ALERTS_API_KEY': ' ' }), /ALERTS_API_URL and ALERTS_API_KEY/);
        assert.throws (() => loadAlertsConfig ({ 'ALERTS_EVENTS': 'on', [flag]: 'on', ...good, 'DEPLOYMENT_ENV': ' ' }), /DEPLOYMENT_ENV/);
        assert.throws (() => loadAlertsConfig ({ [flag]: 'maybe', ...good }), new RegExp (flag));
    }
    assert.throws (() => loadAlertsConfig ({ 'ALERTS_EVENTS_OPENAI': 'on', ...good }), /needs ALERTS_EVENTS/);
    for (const url of [ 'http://alerts.example.com', 'https://alerts.example.com/api', 'ftp://alerts', 'nonsense' ]) {
        assert.throws (() => loadAlertsConfig ({ 'ALERTS_TOOLS': 'on', ...good, 'ALERTS_API_URL': url }), /ALERTS_API_URL/, url);
    }
    for (const url of [ 'http://alerts:8080', 'http://127.0.0.1:8080/', 'http://172.17.0.1:8080' ]) {
        assert.equal (loadAlertsConfig ({ 'ALERTS_TOOLS': 'on', ...good, 'ALERTS_API_URL': url })?.apiUrl, new URL (url).origin);
    }
    assert.throws (() => loadAlertsConfig ({ 'ALERTS_TOOLS': 'on', ...good, 'ALERTS_API_KEY': 'short' }), /32 characters/);
    assert.throws (() => loadAlertsConfig ({ 'ALERTS_TOOLS': 'on', ...good, 'ALERTS_TIMEOUT_MS': '11999' }), /ALERTS_TIMEOUT_MS must be a number >= 12000/);
    assert.equal (loadAlertsConfig ({ 'ALERTS_TOOLS': 'on', ...good, 'DEPLOYMENT_ENV': 'production' })?.internalTest, false);
    assert.equal (loadAlertsConfig ({ 'ALERTS_TOOLS': 'on', ...good })?.internalTest, true);
});
