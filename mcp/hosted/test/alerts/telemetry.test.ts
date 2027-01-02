import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTelemetry, telemetryConfigFromEnv } from '../../src/telemetry/index.js';
import { redactSecretsInText } from '../../src/telemetry/redact.js';
import { loadConfig } from '../../src/config.js';
import { startHostedServer } from '../../src/server.js';
import { createVenue } from '../helpers/venue.js';
import { FakeAlertsApi, SERVICE_KEY } from './fakeAlertsApi.js';
import { FLAGS, send, tool, ERAS, ID } from './helpers.js';
import zlib from 'node:zlib';

// The real telemetry in front of a PostHog that is a function in this process: what would leave

async function start (env: Record<string, string>) {
    const api = await new FakeAlertsApi ().start ();
    const venue = createVenue ([ 'alpha' ]);
    const all: Record<string, string> = { 'PORT': '0', 'HOST': '127.0.0.1', 'EXCHANGES': 'alpha', 'MARKETS_REFRESH_MINUTES': '0', 'RATE_LIMIT_BURST': '1000', 'POSTHOG_LOGS_REQUEST_SAMPLE_RATE': '1', 'POSTHOG_LOGS_LEVEL': 'debug', 'LOG_LEVEL': 'debug', ...FLAGS, 'ALERTS_API_URL': api.url, ...env };
    const sent: string[] = [];
    const lines: string[] = [];
    const telemetry = await createTelemetry ({
        ...telemetryConfigFromEnv (all),
        'token': 'phc_test',
        'clientHashSecret': 'test',
        'stdout': (line) => lines.push (line),
        'fetch': (async (input: any, init: any) => {
            const body = init?.body;
            const raw = (typeof body === 'string') ? Buffer.from (body) : Buffer.from (await new Response (body).arrayBuffer ());
            sent.push ((raw[0] === 0x1f && raw[1] === 0x8b) ? zlib.gunzipSync (raw).toString () : raw.toString ());
            return new Response ('{}', { 'status': 200 });
        }) as any,
    });
    const server = await startHostedServer ({ 'config': loadConfig (all, 'test'), 'ccxt': venue.module, telemetry });
    while (!server.hosted.ready ()) {
        await new Promise ((resolve) => setTimeout (resolve, 10));
    }
    return { api, 'url': server.url.href, sent, lines, 'finish': async () => {
        venue.release ();
        await server.stop ('test');
        await api.stop ();
        return sent.flatMap ((body) => {
            try {
                return JSON.parse (body).batch ?? [];
            } catch (e) {
                return [];
            }
        });
    } };
}

const MARK = 'MARKER';

test ('M1 telemetry: nothing about the person leaves: no ID, address, note, level, pass or free text, on success and on error', async () => {
    const { api, url, sent, lines, finish } = await start ({});
    const secrets: string[] = [ MARK, '98765.4321' ];
    for (const era of ERAS) {
        const context = MARK + ' tell https://hooks.zapier.com/hooks/catch/1/' + MARK;
        const created = await tool (url, era, 'create_alert', { 'kind': 'price', 'exchange': 'binance', 'symbol': 'BTC/USDT', 'condition': 'crosses_above', 'value': '98765.4321', 'note': MARK, context });
        const alertsId = created.text.match (ID)?.[0] as string;
        const alertId = created.data.alert.alertId;
        const pass = created.result._meta['ccxt/alerts'].pass;
        const hook = await tool (url, era, 'add_alert_destination', { alertsId, 'type': 'webhook', 'url': 'https://hooks.example.com/' + MARK + '?key=' + MARK, 'label': MARK, context });
        await tool (url, era, 'test_alert', { alertsId, alertId });
        await tool (url, era, 'show_alerts', { alertsId, context });
        await tool (url, era, 'alerts_panel', { 'action': 'history', pass, 'id': alertId });
        await tool (url, era, 'add_alert_destination', { alertsId, 'type': 'discord', 'url': 'https://discord.com/api/webhooks/' + MARK });
        await tool (url, era, 'add_alert_destination', { alertsId, 'type': 'webhook', 'url': 'http://' + MARK });
        await tool (url, era, 'show_alerts', { 'alertsId': 'al_' + MARK });
        await tool (url, era, 'preview_alert', { 'kind': MARK, 'exchange': MARK });
        api.broken = 'cut';
        await tool (url, era, 'update_alert', { alertsId, alertId, 'note': MARK });
        api.broken = 'no';
        await tool (url, era, 'get_tickers', { 'exchange': 'alpha', 'symbols': [ 'BTC/USDT' ], 'context': 'my code is ' + alertsId });
        await send (url, era, 'events/subscribe', { 'name': 'price.crossed', 'arguments': { 'exchange': 'binance', 'symbol': 'BTC/USDT', 'condition': 'crosses_above', 'value': '98765.4321' }, 'delivery': { 'mode': 'webhook', 'url': 'https://receiver.example.com/' + MARK, 'secret': 'whsec_' + Buffer.alloc (32, 9).toString ('base64') } }, { 'headers': { 'authorization': 'Bearer ' + alertsId } });
        secrets.push (alertsId, pass, hook.data.signingSecret, 'whsec_', SERVICE_KEY, alertsId.slice (3, 20));
    }
    const events = await finish ();
    const everything = sent.join ('\n') + '\n' + lines.join ('\n');
    for (const secret of secrets) {
        assert.equal (everything.includes (secret), false, 'left the process: ' + secret.slice (0, 8));
    }
    const calls = events.filter ((event: any) => event.event === '$mcp_tool_call');
    const alerts = calls.filter ((event: any) => /alert/.test (event.properties.$mcp_tool_name));
    assert.ok (alerts.length >= 18, String (alerts.length));
    for (const { properties } of alerts) {
        assert.equal ('$mcp_response' in properties, false);
        assert.equal ('$mcp_intent' in properties, false);
        assert.equal (typeof properties.response_bytes, 'number');
    }
    const created = alerts.find ((event: any) => event.properties.$mcp_tool_name === 'create_alert').properties;
    assert.deepEqual (created.$mcp_parameters.request.params.arguments, { 'kind': 'price', 'exchange': 'binance', 'condition': 'crosses_above' });
    assert.equal (created.exchange, 'binance');
    const refused = alerts.find ((event: any) => event.properties.error_code === 'UNAUTHORIZED').properties;
    assert.equal (refused.error_class, 'invalid_input');
    assert.equal (events.some ((event: any) => event.event === '$exception' && /alert/.test (String (event.properties.$mcp_tool_name))), false, 'expected errors open no issue');
    const market = calls.find ((event: any) => event.properties.$mcp_tool_name === 'get_tickers').properties;
    assert.ok (market.$mcp_response, 'the market tools report as before');
    for (const event of events) {
        assert.equal (event.properties.internal_test, true, event.event + ' is marked as a test');
    }
    assert.ok (lines.filter ((line) => line.includes ('"msg":"request"')).every ((line) => JSON.parse (line).internal_test === true));
});

test ('M1 telemetry: production is never marked, and without a flag no other deployment is', async () => {
    const { url, finish } = await start ({ 'DEPLOYMENT_ENV': 'production' });
    await tool (url, 'legacy', 'preview_alert', { 'kind': 'price', 'exchange': 'binance', 'symbol': 'BTC/USDT', 'condition': 'crosses_above', 'value': '1' });
    const events = await finish ();
    assert.ok (events.length > 0);
    assert.ok (events.every ((event: any) => event.properties.internal_test === false));
    const url2 = { 'ALERTS_API_URL': 'https://alerts.example.com', 'ALERTS_API_KEY': SERVICE_KEY };
    assert.equal (telemetryConfigFromEnv ({ 'DEPLOYMENT_ENV': 'staging', ...url2 }).internalTest, false);
    assert.equal (telemetryConfigFromEnv ({ 'DEPLOYMENT_ENV': 'staging', 'ALERTS_EVENTS': 'on' }).internalTest, true);
    assert.equal (telemetryConfigFromEnv ({ 'DEPLOYMENT_ENV': 'production', 'ALERTS_TOOLS': 'on' }).internalTest, false);
});

test ('M1 telemetry: the scrubber knows our own secrets in any text', () => {
    for (const secret of [ 'al_' + 'a1'.repeat (16), 'al_7Kq4abcdxxxxxxxxxxxxxxxxxxxxx9Tz', 'alp_eyJvIjoiMSJ9.c2lnbmF0dXJl', 'whsec_' + Buffer.alloc (24, 1).toString ('base64') ]) {
        assert.equal (redactSecretsInText ('use ' + secret + ' please'), 'use [redacted] please');
    }
    assert.equal (redactSecretsInText ('all_alerts and alr_5f2abc12345'), 'all_alerts and alr_5f2abc12345');
});
