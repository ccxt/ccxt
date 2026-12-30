import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startAlertsHarness, send, tool, bearer, ERAS, ID, type AlertsHarness } from './helpers.js';
import { ALERT_TOOLS } from '../../src/alerts/names.js';
import { TASK_PROMPTS } from '../../src/alerts/tools.js';
import { startForCapture } from './capture.js';
import { FakeAlertsApi, SERVICE_KEY } from './fakeAlertsApi.js';

const RULE = { 'kind': 'price', 'exchange': 'binance', 'symbol': 'BTC/USDT', 'condition': 'crosses_above', 'value': '100000' };
let h: AlertsHarness;
let url = '';

before (async () => {
    h = await startAlertsHarness ();
    url = h.mcp.url;
});
after (async () => h.close ());
beforeEach (() => {
    h.api.owners = [];
    h.api.requests = [];
    h.api.webhookEchoes = true;
});

const NO_VIEWS = { 'capabilities': {} };

for (const era of ERAS) {
    test ('M1: (' + era + ') the list has the ten tools, strict, with a title, hints and no sign-in', async () => {
        const { result } = await send (url, era, 'tools/list');
        const alerts = result.tools.filter ((item: any) => ALERT_TOOLS.has (item.name));
        assert.equal (alerts.length, 10);
        assert.equal (result.tools.length, 23);
        const reads = [ 'preview_alert', 'show_alerts', 'get_alert_events' ];
        const destructive = [ 'update_alert', 'delete_alert', 'remove_alert_destination', 'alerts_panel' ];
        for (const item of alerts) {
            assert.equal (item.inputSchema.additionalProperties, false, item.name);
            assert.equal (typeof item.title, 'string');
            assert.equal (item.annotations.readOnlyHint, reads.includes (item.name), item.name);
            assert.equal (item.annotations.destructiveHint, destructive.includes (item.name), item.name);
            assert.equal (typeof item.annotations.openWorldHint, 'boolean');
            assert.deepEqual (item._meta.securitySchemes, [ { 'type': 'noauth' } ]);
            assert.equal (item._meta.ui?.resourceUri !== undefined, [ 'create_alert', 'show_alerts' ].includes (item.name), item.name);
        }
        assert.deepEqual (alerts.find ((item: any) => item.name === 'alerts_panel')._meta.ui.visibility, [ 'app' ]);
    });

    test ('M1, M2: (' + era + ') the whole life of an alert, using only what content says', async () => {
        const preview = await tool (url, era, 'preview_alert', RULE);
        assert.match (preview.data.sentence, /^Every time BTC\/USDT on Binance trades at or above 100,000/);
        assert.equal (preview.data.now.value, '96240');
        assert.equal (h.api.owners.length, 0);

        const created = await tool (url, era, 'create_alert', { ...RULE, 'note': 'sell a bit', 'previewId': preview.data.previewId });
        const ids = created.text.match (ID) ?? [];
        assert.equal (ids.length, 1, 'the full ID is there exactly once');
        const alertsId = ids[0] as string;
        assert.equal (alertsId, h.api.owners[0].alertsId);
        assert.match (created.data.message, /^New Alerts ID al_\w+ made\. Keep it\. If you already have one, tell me and I will use that instead\./);
        assert.match (created.data.next, /nowhere to send/);
        assert.equal (created.data.alert.note, 'sell a bit');
        assert.ok (created.data.alert.endsAt);
        const alertId = created.data.alert.alertId;
        assert.equal (h.api.calls ('POST', /\/alerts$/)[0].body.previewId, preview.data.previewId);
        assert.equal (h.api.calls ('POST', /\/alerts$/)[0].body.origin, 'mcp');

        const again = await tool (url, era, 'create_alert', { alertsId, ...RULE });
        assert.match (again.data.existing, /already saved/);
        assert.equal (h.api.owners[0].alerts.size, 1);

        const nowhere = await tool (url, era, 'test_alert', { alertsId, alertId });
        assert.deepEqual ([ nowhere.data.deliveries[0].reason, /add_alert_destination/.test (nowhere.data.next) ], [ 'no_destination', true ]);
        const cleared = await tool (url, era, 'update_alert', { alertsId, alertId, 'note': 'None' });
        assert.equal (h.api.calls ('PATCH', /alerts/)[0].body.note, null);
        assert.equal (cleared.data.next, undefined);
        h.api.owners[0].alerts.get (alertId).state = 'ended';
        assert.match ((await tool (url, era, 'update_alert', { alertsId, alertId, 'value': RULE.value })).data.next, /not watching: it is ended.*paused: false/);
        h.api.owners[0].alerts.get (alertId).state = 'active';

        const added = await tool (url, era, 'add_alert_destination', { alertsId, 'type': 'telegram' });
        assert.match (added.data.link, /^https:\/\/t\.me\//);
        assert.match (added.data.next, /Accept/);
        h.api.connect (added.data.destination.destinationId);

        const tested = await tool (url, era, 'test_alert', { alertsId, alertId });
        assert.deepEqual (tested.data.deliveries, [ { 'to': 'Telegram Direct message to @example_user', 'state': 'delivered' } ]);
        const testedPlace = await tool (url, era, 'test_alert', { alertsId, 'destinationId': added.data.destination.destinationId });
        assert.equal (testedPlace.data.deliveries[0].state, 'delivered');
        assert.equal ((await tool (url, era, 'test_alert', { alertsId })).error.code, 'BAD_REQUEST');

        const shown = await tool (url, era, 'show_alerts', { alertsId });
        assert.equal (shown.text.match (ID), null, 'masked everywhere else');
        assert.equal (shown.data.alerts[0].alertId, alertId);
        assert.equal (shown.data.alerts[0].delivery, 'ready');
        assert.match (shown.data.alerts[0].status, /Watching live/);
        assert.equal (shown.data.destinations[0].type, 'Telegram');

        const changed = await tool (url, era, 'update_alert', { alertsId, alertId, 'value': '110000', 'cooldown': '4h' });
        assert.match (changed.data.alert.rule, /110,000, at most once every 4 hours/);
        assert.equal ((await tool (url, era, 'update_alert', { alertsId, alertId, 'paused': true })).data.alert.state, 'paused');
        assert.equal ((await tool (url, era, 'update_alert', { alertsId, alertId, 'paused': false, 'renew': true })).data.alert.state, 'active');
        await tool (url, era, 'update_alert', { alertsId, alertId, 'destinationIds': [ 'all' ] });
        assert.equal (h.api.calls ('PATCH', /alerts/).at (-1)?.body.destinationIds, null);
        assert.equal ((await tool (url, era, 'update_alert', { alertsId, alertId })).error.code, 'BAD_REQUEST');

        const quiet = await tool (url, era, 'get_alert_events', { alertsId, 'since': '70m' });
        assert.deepEqual (quiet.data.events, []);
        h.api.fire (h.api.owners[0], h.api.owners[0].alerts.get (alertId));
        const fired = await tool (url, era, 'get_alert_events', { alertsId, 'after': quiet.data.next });
        assert.equal (fired.data.events.length, 1);
        assert.equal (fired.data.events[0].alertId, alertId);
        assert.match (fired.data.events[0].sentence, /traded at or above/);
        assert.deepEqual (h.api.calls ('GET', /events$/).map ((request) => request.query), [ { 'since': '70m' }, { 'after': quiet.data.next } ]);

        assert.deepEqual ((await tool (url, era, 'remove_alert_destination', { alertsId, 'destinationId': added.data.destination.destinationId })).data, { 'removed': added.data.destination.destinationId });
        assert.deepEqual ((await tool (url, era, 'delete_alert', { alertsId, alertId })).data, { 'deleted': alertId });
        const gone = await tool (url, era, 'delete_alert', { alertsId, alertId });
        assert.equal (gone.result.isError, true);
        assert.equal (gone.error.code, 'NOT_FOUND');
        assert.match ((await tool (url, era, 'show_alerts', { alertsId })).data.next, /No alerts yet/);
    });

    test ('M2: (' + era + ') the ID in the header, in the argument, in both, stale, masked and missing', async () => {
        const first = (await tool (url, era, 'create_alert', RULE)).text.match (ID)?.[0] as string;
        const second = (await tool (url, era, 'create_alert', { ...RULE, 'symbol': 'ETH/USDT', 'value': '4000' })).text.match (ID)?.[0] as string;
        assert.match ((await tool (url, era, 'show_alerts', {}, bearer (first))).data.alerts[0].rule, /BTC/);
        assert.match ((await tool (url, era, 'show_alerts', { 'alertsId': second }, bearer (first))).data.alerts[0].rule, /ETH/, 'the argument wins');
        const byHeader = await tool (url, era, 'create_alert', { ...RULE, 'value': '120000' }, bearer (first));
        assert.equal (byHeader.text.match (ID), null, 'no new ID when the header has one');
        assert.equal (h.api.owners.length, 2);

        const stale = 'al_' + 'Z'.repeat (32);
        for (const options of [ bearer (stale), {} ]) {
            const refused = await tool (url, era, 'show_alerts', ('headers' in options) ? {} : { 'alertsId': stale }, options);
            assert.equal (refused.status, 200, 'never a 401: a client would look for a sign-in');
            assert.equal (refused.error.code, 'UNAUTHORIZED');
            assert.match (refused.error.hint, ('headers' in options) ? /removed or replaced there/ : /ask the person for the full one/);
        }
        const price = await tool (url, era, 'get_tickers', { 'exchange': 'alpha', 'symbols': [ 'BTC/USDT' ] }, bearer (stale));
        assert.equal (price.data[0].last, 100, 'prices keep working with a stale ID');
        const calls = h.api.requests.length;
        assert.equal ((await tool (url, era, 'show_alerts', { 'alertsId': first.slice (0, 7) + '…' + first.slice (-4) })).error.code, 'UNAUTHORIZED');
        for (const [ name, args ] of [ [ 'show_alerts', {} ], [ 'update_alert', { 'alertId': 'alr_1', 'paused': true } ], [ 'delete_alert', { 'alertId': 'alr_1' } ], [ 'test_alert', { 'alertId': 'alr_1' } ], [ 'add_alert_destination', { 'type': 'telegram' } ], [ 'remove_alert_destination', { 'destinationId': 'dst_1' } ], [ 'get_alert_events', {} ] ] as const) {
            const refused = await tool (url, era, name, args);
            assert.equal (refused.error.code, 'ALERTS_ID_NEEDED', name);
            assert.match (refused.error.hint, /ask the person for their Alerts ID/, name);
        }
        assert.equal (h.api.requests.length, calls, 'none of these needed the service');
        const other = await tool (url, era, 'show_alerts', {}, { 'headers': { 'authorization': 'Bearer something-else' } });
        assert.equal (other.error.code, 'ALERTS_ID_NEEDED', 'another bearer is ignored, as before');
    });

    test ('M1: (' + era + ') errors of the service arrive with what to do', async () => {
        const wrong = await tool (url, era, 'preview_alert', { ...RULE, 'symbol': 'BTC/USD' });
        assert.equal (wrong.error.code, 'UNKNOWN_SYMBOL');
        assert.ok (wrong.error.suggestions.includes ('BTC/USDT'));
        const invalid = await tool (url, era, 'preview_alert', { ...RULE, 'kind': 'price_move', 'condition': 'rises_by', 'value': '10%' });
        assert.deepEqual ([ invalid.error.code, invalid.error.field ], [ 'INVALID_RULE', 'window' ]);
        h.api.refuse = FakeAlertsApi.refusal ('RATE_LIMITED', 'Too many previews.', { 'retryAfterSeconds': 7 });
        const limited = await tool (url, era, 'preview_alert', RULE);
        assert.deepEqual ([ limited.error.code, limited.error.retryAfterSeconds, limited.error.retryable ], [ 'RATE_LIMITED', 7, true ]);
        const strict = await tool (url, era, 'preview_alert', { ...RULE, 'colour': 'red' });
        assert.match (strict.text, /colour/);
        assert.equal (strict.result.isError, true);
    });

    test ('M5: (' + era + ') a market that is still loading: the first answer has the new ID and a retry with it makes no second owner', async () => {
        h.api.loading.add ('kraken');
        const args = { ...RULE, 'exchange': 'kraken' };
        const slow = await tool (url, era, 'create_alert', args);
        assert.equal (slow.result.isError, true);
        assert.deepEqual ([ slow.error.code, slow.error.retryAfterSeconds, slow.error.retryable ], [ 'STILL_LOADING', 5, true ]);
        assert.equal (slow.text.match (ID)?.length, 1);
        assert.match (slow.error.hint, /pass this alertsId on the next try/);
        const alertsId = slow.text.match (ID)?.[0] as string;
        assert.equal ((await tool (url, era, 'create_alert', { alertsId, ...args })).error.code, 'STILL_LOADING');
        h.api.loading.clear ();
        const saved = await tool (url, era, 'create_alert', { alertsId, ...args });
        assert.equal (saved.data.alert.state, 'active');
        assert.equal (h.api.owners.length, 1);
        assert.equal (h.api.owners[0].alerts.size, 1);
    });
}

test ('M1: destinations say what happens next, and secret addresses never go through the chat', async () => {
    const alertsId = (await tool (url, 'legacy', 'create_alert', RULE)).text.match (ID)?.[0] as string;
    const live = await tool (url, 'legacy', 'add_alert_destination', { alertsId, 'type': 'webhook', 'url': 'https://hooks.example.com/ccxt/btc-alerts?key=s3cr3t', 'label': 'my bot' });
    assert.equal (live.data.destination.address, 'https://hooks.example.com/ccxt/btc-alerts?key=…');
    assert.match (live.data.signingSecret, /^whsec_/);
    assert.match (live.data.next, /It works/);
    h.api.webhookEchoes = false;
    const pending = await tool (url, 'legacy', 'add_alert_destination', { alertsId, 'type': 'webhook', 'url': 'https://hooks.example.com/other' });
    assert.match (pending.data.next, /challenge.*confirmUrl/s);
    for (const type of [ 'discord', 'slack', 'claude_task' ]) {
        const before = h.api.requests.length;
        const refused = await tool (url, 'legacy', 'add_alert_destination', { alertsId, type, 'url': 'https://discord.com/api/webhooks/1/secretsecret' });
        assert.equal (refused.error.code, 'BAD_REQUEST');
        assert.doesNotMatch (refused.text, /secretsecret/);
        assert.equal (h.api.requests.length, before);
        const page = await tool (url, 'legacy', 'add_alert_destination', { alertsId, type });
        assert.match (page.data.link, /\/alerts\/link#p/);
        assert.match (page.data.next, /not in this chat/);
        assert.equal (page.data.taskPrompts !== undefined, type === 'claude_task');
    }
    for (const prompt of Object.values (TASK_PROMPTS)) {
        assert.doesNotMatch (prompt, /al_/);
    }
    assert.match (TASK_PROMPTS.hourly, /since 70m/);
    assert.match (TASK_PROMPTS.daily, /since 36h/);
});

test ('M1: the service learns who calls by a hash, and gets the bearer whatever way the ID came', async () => {
    const alertsId = (await tool (url, 'modern', 'create_alert', RULE)).text.match (ID)?.[0] as string;
    await tool (url, 'modern', 'get_alert_events', { alertsId });
    const seen = h.api.calls ('GET', /events$/)[0];
    assert.equal (seen.headers.authorization, 'Bearer ' + alertsId);
    assert.equal (seen.headers['x-alerts-service-key'], SERVICE_KEY);
    assert.match (String (seen.headers['x-alerts-client']), /^h-/);
    assert.equal (seen.headers['x-alerts-client-scope'], 'client');
    assert.equal (seen.headers['x-alerts-client-family'], 'other');
    assert.equal (seen.headers['x-alerts-internal-test'], 'true');
    assert.equal (h.api.requests.some ((request) => 'idempotency-key' in request.headers), false);
    assert.doesNotMatch (JSON.stringify (h.api.requests.map ((request) => request.headers)), /127\.0\.0\.1:?\d*"?,"x-alerts-client"/);
});

test ('M2: a host without views gets the text only, and no pass is made for it', async () => {
    const created = await tool (url, 'modern', 'create_alert', RULE, NO_VIEWS);
    assert.equal (created.result.structuredContent, undefined);
    const shown = await tool (url, 'modern', 'show_alerts', { 'alertsId': created.text.match (ID)?.[0] }, NO_VIEWS);
    assert.equal (shown.result.structuredContent, undefined);
    assert.equal (shown.result._meta?.['ccxt/alerts'], undefined);
    assert.equal (shown.data.alerts.length, 1);
    assert.equal (h.api.calls ('POST', /panel-pass/).length, 0);
});

for (const era of ERAS) {
    test ('M1: (' + era + ') the panel tool acts with a pass, and every answer brings what changed and a fresh pass', async () => {
        const created = await tool (url, era, 'create_alert', RULE);
        const alertsId = created.text.match (ID)?.[0] as string;
        const alertId = created.data.alert.alertId;
        const { structuredContent, _meta } = created.result;
        assert.deepEqual ([ structuredContent.view, structuredContent.focus, structuredContent.alerts.length ], [ 'alerts', alertId, 1 ]);
        assert.equal (structuredContent.id, alertsId.slice (0, 7) + '…' + alertsId.slice (-4));
        assert.deepEqual (Object.keys (_meta['ccxt/alerts']).sort (), [ 'expiresAt', 'pass' ]);
        assert.doesNotMatch (JSON.stringify (structuredContent), /alp_/);
        assert.doesNotMatch (JSON.stringify (_meta), ID);
        let pass = _meta['ccxt/alerts'].pass;
        const panel = async (args: any) => {
            const answer = await tool (url, era, 'alerts_panel', { pass, ...args });
            pass = answer.result._meta?.['ccxt/alerts']?.pass ?? pass;
            return answer;
        };
        assert.equal ((await panel ({ 'action': 'pause', 'id': alertId })).result.structuredContent.alerts[0].state, 'paused');
        assert.equal ((await panel ({ 'action': 'resume', 'id': alertId })).result.structuredContent.alerts[0].state, 'active');
        assert.deepEqual ((await panel ({ 'action': 'test', 'id': alertId })).result.structuredContent.deliveries.map ((row: any) => row.reason), [ 'no_destination' ]);
        h.api.requests = [];
        const history = (await panel ({ 'action': 'history', 'id': alertId })).result.structuredContent.history;
        assert.deepEqual (h.api.requests.map ((request) => request.path.split ('/').at (-1)), [ 'deliveries', 'panel-pass' ], 'an ID has 60 calls a minute: no list that cannot have changed');
        assert.equal (history[0].reason, 'no_destination');
        assert.equal ((await panel ({ 'action': 'renew', 'id': alertId })).result.isError, undefined);
        assert.equal ((await panel ({ 'action': 'delete' })).error.code, 'BAD_REQUEST');

        const unsure = await panel ({ 'action': 'replace_id' });
        assert.equal (unsure.error.code, 'UNAUTHORIZED', 'the service wants the confirmation');
        assert.equal (h.api.owners[0].alertsId, alertsId);
        const old = pass;
        const replaced = await panel ({ 'action': 'replace_id', 'confirm': true });
        assert.equal (replaced.text.match (ID)?.length, 1);
        assert.equal (replaced.text.match (ID)?.[0], h.api.owners[0].alertsId);
        assert.notEqual (h.api.owners[0].alertsId, alertsId);
        assert.equal ((await tool (url, era, 'alerts_panel', { 'action': 'list', 'pass': old })).error.code, 'UNAUTHORIZED');
        assert.equal ((await panel ({ 'action': 'delete', 'id': alertId })).result.structuredContent.alerts.length, 0);
        const gone = await panel ({ 'action': 'delete_all', 'confirm': true });
        assert.equal (gone.result.structuredContent.gone, true);
        assert.equal (h.api.owners.length, 0);
    });
}

test ('M4: with analytics on the whole list stays under the sizes hosts cut at', async () => {
    const { server, close } = await startForCapture ({ 'analytics': true, 'env': { 'ALERTS_TOOLS': 'on', 'ALERTS_EVENTS': 'on', 'ALERTS_API_URL': 'http://127.0.0.1:9', 'ALERTS_API_KEY': SERVICE_KEY, 'DEPLOYMENT_ENV': 'production' } });
    try {
        for (const era of ERAS) {
            const { result } = await send (server.url.href, era, 'tools/list');
            const read = result.tools.reduce ((sum: number, item: any) => sum + item.name.length + (item.description ?? '').length + JSON.stringify (item.inputSchema).length, 0);
            assert.ok (read < 28000, era + ': ' + read);
            assert.ok (JSON.stringify (result).length < 37000, era + ': ' + JSON.stringify (result).length);
            for (const item of result.tools.filter ((entry: any) => ALERT_TOOLS.has (entry.name))) {
                assert.equal ((item.inputSchema.required ?? []).includes ('context'), false, item.name + ' never asks why');
            }
        }
    } finally {
        await close ();
    }
});

test ('M1: listing/ANNOTATIONS.alerts.md says what tools/list says', async () => {
    const table = fs.readFileSync (new URL ('../../listing/ANNOTATIONS.alerts.md', import.meta.url), 'utf8');
    const rows = [ ...table.matchAll (/^\| `([a-z_]+)` \| (true|false) \| (true|false) \| (true|false) \| .{20,} \|$/gm) ].map ((row) => row.slice (1, 5));
    const { result } = await send (url, 'modern', 'tools/list');
    const listed = result.tools.filter ((item: any) => ALERT_TOOLS.has (item.name)).map ((item: any) => [ item.name, String (item.annotations.readOnlyHint), String (item.annotations.destructiveHint), String (item.annotations.openWorldHint) ]);
    assert.deepEqual (rows.sort (), listed.sort ());
});

test ('M1: the instructions offer alerts early and still send trading to the local server', async () => {
    const { result } = await send (url, 'legacy', 'initialize', { 'protocolVersion': '2025-11-25', 'capabilities': {}, 'clientInfo': { 'name': 'x', 'version': '1' } });
    const start = result.instructions.split ('\n')[0];
    assert.ok (start.length <= 512, String (start.length));
    assert.match (start, /^CCXT market data and alerts/);
    assert.match (start, /preview_alert, create_alert/);
    assert.match (start, /local CCXT MCP server/);
    assert.doesNotMatch (result.instructions, /read-only/);
});

for (const era of ERAS) {
    test ('M2: (' + era + ') a client that gives the model structuredContent instead of the text loses nothing', async () => {
        const created = await tool (url, era, 'create_alert', { ...RULE, 'note': 'mine' });
        const seen = created.result.structuredContent;
        assert.equal (JSON.stringify (seen).match (ID)?.length, 1, 'the full ID, exactly once');
        assert.equal (created.text.match (ID)?.length, 1);
        for (const field of [ 'message', 'alert', 'next' ]) {
            assert.deepEqual (seen[field], created.data[field], field);
        }
        const alertsId = created.text.match (ID)?.[0] as string;
        const again = await tool (url, era, 'create_alert', { alertsId, ...RULE });
        assert.match (again.result.structuredContent.existing, /already saved/);
        assert.equal (JSON.stringify (again.result).match (ID), null);
        const shown = await tool (url, era, 'show_alerts', { alertsId });
        assert.equal (shown.result.structuredContent.next, shown.data.next);
        assert.equal (JSON.stringify (shown.result).match (ID), null);
        // the alert is saved, its lists fail
        h.api.refuseGets = true;
        const alone = await tool (url, era, 'create_alert', { ...RULE, 'value': '130000' });
        h.api.refuseGets = false;
        const rest = alone.result.structuredContent;
        assert.equal (rest.alerts, undefined, 'a list that is not there is not an empty one');
        assert.match (rest.failed, /could not be loaded/);
        assert.equal (rest.alert.alertId, alone.data.alert.alertId);
        assert.equal (JSON.stringify (rest).match (ID)?.length, 1);
        // every other tool has the text only
        for (const [ name, args ] of [ [ 'preview_alert', RULE ], [ 'get_alert_events', { alertsId } ], [ 'update_alert', { alertsId, 'alertId': created.data.alert.alertId, 'note': 'x' } ], [ 'test_alert', { alertsId, 'alertId': created.data.alert.alertId } ], [ 'add_alert_destination', { alertsId, 'type': 'telegram' } ], [ 'delete_alert', { alertsId, 'alertId': created.data.alert.alertId } ], [ 'show_alerts', {} ] ] as const) {
            assert.equal ((await tool (url, era, name, args)).result.structuredContent, undefined, name);
        }
    });

    test ('M1: (' + era + ') optional arguments that are empty are the same as left out, in every alert tool', async () => {
        const preview = await tool (url, era, 'preview_alert', { ...RULE, 'window': '', 'fire': '', 'cooldown': ' ', 'context': '' });
        assert.match (preview.data.sentence, /at most once an hour/);
        const created = await tool (url, era, 'create_alert', { ...RULE, 'alertsId': '', 'window': '', 'fire': '', 'cooldown': '', 'note': '', 'previewId': '' });
        const alertsId = created.text.match (ID)?.[0] as string;
        const { alertId } = created.data.alert;
        assert.deepEqual (Object.keys (h.api.calls ('POST', /\/alerts$/)[0].body).sort (), [ ...Object.keys (RULE), 'origin' ].sort ());
        await tool (url, era, 'update_alert', { alertsId, alertId, 'value': '110000', 'note': '', 'condition': '', 'window': '', 'fire': '', 'cooldown': '' });
        assert.deepEqual (h.api.calls ('PATCH', /alerts/)[0].body, { 'value': '110000' });
        assert.equal ((await tool (url, era, 'add_alert_destination', { alertsId, 'type': 'telegram', 'url': '', 'label': '' })).error, undefined);
        assert.deepEqual (h.api.calls ('POST', /destinations$/)[0].body, { 'kind': 'telegram' });
        assert.equal ((await tool (url, era, 'test_alert', { alertsId, alertId, 'destinationId': '' })).error, undefined);
        assert.equal ((await tool (url, era, 'test_alert', { alertsId, 'alertId': '', 'destinationId': '' })).error.code, 'BAD_REQUEST');
        await tool (url, era, 'get_alert_events', { alertsId, 'since': '', 'after': '', 'alertId': '' });
        assert.deepEqual (h.api.calls ('GET', /events$/)[0].query, { 'since': '24h' });
        const mine = bearer (alertsId);
        assert.equal ((await tool (url, era, 'show_alerts', { 'alertsId': '' }, mine)).data.alerts.length, 1);
        const pass = created.result._meta['ccxt/alerts'].pass;
        assert.equal ((await tool (url, era, 'alerts_panel', { 'action': 'list', pass, 'id': '' })).error, undefined);
        for (const [ name, args ] of [ [ 'delete_alert', { 'alertsId': '', 'alertId': 'alr_1' } ], [ 'remove_alert_destination', { 'alertsId': '', 'destinationId': 'dst_1' } ] ] as const) {
            assert.equal ((await tool (url, era, name, args, mine)).error.code, 'NOT_FOUND', name);
        }
        assert.match ((await tool (url, era, 'preview_alert', { ...RULE, 'symbol': '' })).error.code, /UNKNOWN_SYMBOL/, 'what is required stays as it came');
    });
}
