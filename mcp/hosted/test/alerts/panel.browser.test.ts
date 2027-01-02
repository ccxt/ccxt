import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error the canned payloads of the view previews have no types
import { bookPayload, chartPayload, tickersPayload } from '../../../scripts/preview-payloads.mjs';
import { readUiAsset, renderView, withViewAnalytics } from '../../../ts/ui.js';
import { withAlerts } from '../../src/alerts/views.js';
import { startAlertsHarness, send, tool, ID, type AlertsHarness } from './helpers.js';
import { findPlaywright, openView, type HostKind, type OpenView } from './hostEmulator.js';

// M3: the panel and the views' "Create alert" button in a real browser, inside pages that behave like the apps.
// Every press goes through the real hosted server to the stand-in for the alerts service.

const playwright = findPlaywright ();
const options = { 'skip': (playwright === undefined) ? 'no browser installed' : false };
let h: AlertsHarness;
let browser: any;
let url = '';
let panelHtml = '';
let chartHtml = '';
let bookHtml = '';
let tickersHtml = '';
let alertsId = '';
let alertId = '';

before (async () => {
    if (playwright === undefined) {
        return;
    }
    h = await startAlertsHarness ();
    url = h.mcp.url;
    browser = await playwright.chromium.launch ();
    const { resources } = (await send (url, 'legacy', 'resources/list')).result;
    const read = async (name: string) => (await send (url, 'legacy', 'resources/read', { 'uri': resources.find ((item: any) => item.name === name).uri })).result.contents[0].text;
    panelHtml = await read ('ccxt-alerts');
    chartHtml = await read ('ccxt-chart');
    bookHtml = await read ('ccxt-orderbook');
    tickersHtml = await read ('ccxt-tickers');
});
after (async () => {
    await browser?.close ();
    await h?.close ();
});
beforeEach (async () => {
    if (playwright === undefined) {
        return;
    }
    h.api.owners = [];
    h.api.requests = [];
    h.api.passTtlMs = 3600000;
    const created = await tool (url, 'legacy', 'create_alert', { 'kind': 'price', 'exchange': 'binance', 'symbol': 'BTC/USDT', 'condition': 'crosses_below', 'value': '90000' });
    alertsId = created.text.match (ID)?.[0] as string;
    alertId = created.data.alert.alertId;
    await tool (url, 'legacy', 'add_alert_destination', { alertsId, 'type': 'webhook', 'url': 'https://hooks.example.com/ccxt/btc-alerts' });
});

const call = async (name: string, args: any) => (await tool (url, 'legacy', name, args)).result;
const show = async () => call ('show_alerts', { alertsId });
const key = (view: OpenView, name: string) => view.frame.locator ('[data-key="' + name + '"]');
const status = (view: OpenView, text: string) => view.frame.waitForFunction ((expected: string) => document.getElementById ('status')?.textContent?.includes (expected), text);

async function openPanel (kind: HostKind, result?: any, more: any = {}): Promise<OpenView> {
    const view = await openView (browser, panelHtml, {}, result ?? await show (), { kind, call, ...more });
    await view.frame.waitForSelector ('.row, .none');
    return view;
}

for (const kind of [ 'claude', 'chatgpt', 'chatgpt-old' ] as const) {
    test ('M3: panel in ' + kind + ': details, history, test, pause, resume, delete after a question', options, async () => {
        const view = await openPanel (kind);
        assert.match (await view.frame.locator ('.row').first ().innerText (), /Every time BTC\/USDT on Binance trades at or below 90,000/);
        await key (view, 'open:' + alertId).click ();
        await view.frame.waitForFunction (() => document.querySelector ('.detail')?.textContent?.includes ('It has not fired'));
        assert.match (await view.frame.locator ('.detail').innerText (), /https:\/\/hooks\.example\.com\/ccxt\/btc-alerts/);
        await key (view, 'test:' + alertId).click ();
        await status (view, 'Webhook: Received, 200 in 140 ms.');
        await view.frame.waitForSelector ('.event');
        await key (view, 'pause:' + alertId).click ();
        await view.frame.waitForFunction (() => document.querySelector ('.state')?.textContent === 'Paused');
        assert.equal (h.api.owners[0].alerts.get (alertId).state, 'paused');
        assert.equal (await view.frame.evaluate (() => document.activeElement?.textContent), 'Resume', 'the focus stays on the button');
        await key (view, 'pause:' + alertId).click ();
        await view.frame.waitForFunction (() => document.querySelector ('.state')?.textContent === 'Watching');
        await key (view, 'delete:' + alertId).click ();
        assert.equal (h.api.owners[0].alerts.size, 1, 'the first press only asks');
        await key (view, 'delete:' + alertId + ':no').click ();
        await key (view, 'delete:' + alertId).click ();
        await key (view, 'delete:' + alertId + ':yes').click ();
        await status (view, 'Deleted.');
        assert.equal (h.api.owners[0].alerts.size, 0);
        assert.deepEqual (view.errors, []);
        assert.ok (view.calls.every ((item) => item.name === 'alerts_panel' && item.args.pass.startsWith ('alp_')));
        await view.close ();
    });
}

test ('M3: panel: destinations are tested and removed, and a new one is asked for in the chat', options, async () => {
    const view = await openPanel ('claude');
    const place = [ ...h.api.owners[0].destinations.keys () ][0];
    await key (view, 'try:' + place).click ();
    await status (view, 'Webhook: Received');
    await key (view, 'remove:' + place).click ();
    await key (view, 'remove:' + place + ':yes').click ();
    await status (view, 'Removed.');
    assert.equal (h.api.owners[0].destinations.size, 0);
    assert.match (await view.frame.locator ('.state').first ().innerText (), /Nowhere to send yet/);
    await key (view, 'add').click ();
    await status (view, 'Sent to the chat');
    assert.match (view.messages[0], /Add a destination/);
    await view.close ();
});

test ('M3: panel: the ID is replaced after a question and the new one is shown once', options, async () => {
    const view = await openPanel ('claude');
    await key (view, 'replace:ask').click ();
    assert.equal (h.api.owners[0].alertsId, alertsId);
    await key (view, 'replace').click ();
    await view.frame.waitForSelector ('.notice textarea');
    const shown = await view.frame.locator ('.notice textarea').inputValue ();
    assert.equal (shown, h.api.owners[0].alertsId);
    assert.notEqual (shown, alertsId);
    await key (view, 'tell').click ();
    await status (view, 'Sent to the chat');
    assert.ok (view.messages[0].includes (shown));
    await key (view, 'pause:' + alertId).click ();
    await view.frame.waitForFunction (() => document.querySelector ('.state')?.textContent === 'Paused');
    await view.close ();
});

test ('M3: panel: an app that hides the text of an answer cannot replace the ID and lose the new one', options, async () => {
    const view = await openPanel ('claude', undefined, { 'call': async (name: string, args: any) => ({ ...await call (name, args), 'content': undefined }) });
    await key (view, 'replace:ask').click ();
    await key (view, 'replace').click ();
    await status (view, 'nothing was changed');
    assert.equal (h.api.owners[0].alertsId, alertsId);
    await view.close ();
});

test ('M3: panel: everything is deleted after a question', options, async () => {
    const view = await openPanel ('chatgpt');
    await key (view, 'everything:ask').click ();
    await key (view, 'everything:no').click ();
    assert.equal (h.api.owners.length, 1);
    await key (view, 'everything:ask').click ();
    await key (view, 'everything').click ();
    await view.frame.waitForFunction (() => document.body.innerText.includes ('Everything was deleted'));
    assert.equal (h.api.owners.length, 0);
    await view.close ();
});

test ('M3: panel without a pass (dropped _meta, or an old chat): the same data, and the buttons ask in the chat', options, async () => {
    const old = await show ();
    old._meta['ccxt/alerts'].expiresAt = new Date (Date.now () - 1000).toISOString ();
    for (const [ kind, result ] of [ [ 'no-meta', undefined ], [ 'claude', old ] ] as const) {
        const view = await openPanel (kind, result);
        assert.match (await view.frame.locator ('.notice').innerText (), /ask in the chat/);
        assert.equal (await key (view, 'replace:ask').count (), 0);
        await key (view, 'pause:' + alertId).click ();
        await status (view, 'Sent to the chat');
        assert.match (view.messages[0], new RegExp ('^Pause my CCXT alert ' + alertId));
        assert.equal (view.calls.length, 0);
        assert.equal (h.api.owners[0].alerts.get (alertId).state, 'active');
        await view.close ();
    }
});

test ('M3: panel: a pass the service no longer takes turns the buttons into messages', options, async () => {
    const view = await openPanel ('claude');
    h.api.owners[0].version += 1;
    await key (view, 'pause:' + alertId).click ();
    await status (view, 'too old');
    await view.frame.waitForSelector ('.notice');
    await key (view, 'pause:' + alertId).click ();
    await status (view, 'Sent to the chat');
    assert.equal (view.messages.length, 1);
    await view.close ();
});

test ('M3: panel: a chat opened again shows the old answer, then the present state', options, async () => {
    const old = await show ();
    old.structuredContent.asOf -= 3600000;
    await tool (url, 'legacy', 'update_alert', { alertsId, alertId, 'paused': true });
    const view = await openPanel ('claude', old);
    await view.frame.waitForFunction (() => document.querySelector ('.state')?.textContent === 'Paused');
    assert.deepEqual (view.calls.map ((item) => item.args.action), [ 'list' ]);
    await view.close ();
});

test ('M3: panel: an app that takes no messages gets the text to copy', options, async () => {
    const view = await openPanel ('silent', { ...await show (), '_meta': undefined });
    await view.frame.evaluate (() => { (window as any).ccxtAlerts.timeouts.unasked = 200; });
    await key (view, 'delete:' + alertId).click ();
    await key (view, 'delete:' + alertId + ':yes').click ();
    await view.frame.waitForSelector ('.copybox textarea');
    assert.match (await view.frame.locator ('.copybox textarea').inputValue (), /^Delete my CCXT alert alr_/);
    assert.deepEqual (view.messages, []);
    await view.close ();
});

test ('M3: panel: text from outside is shown as text', options, async () => {
    const evil = '<img src=x onerror="window.hacked=1">';
    const alert = h.api.owners[0].alerts.get (alertId);
    alert.note = evil;
    [ ...h.api.owners[0].destinations.values () ][0].label = evil;
    const view = await openPanel ('claude');
    await key (view, 'open:' + alertId).click ();
    assert.ok ((await view.frame.locator ('.detail').innerText ()).includes (evil));
    assert.equal (await view.frame.evaluate (() => (window as any).hacked), undefined);
    assert.equal (await view.frame.locator ('img').count (), 0);
    await view.close ();
});

// ---- chart ----

const chart = () => ({ ...chartPayload (), 'exchange': 'binance', 'exchangeName': 'Binance' }) as any;
const chartArgs = { 'exchange': 'binance', 'symbol': 'BTC/USDT', 'timeframe': '1h', 'limit': 200 };
const quiet = async () => ({ 'isError': true, 'content': [ { 'type': 'text', 'text': '{"ok":false,"error":{"code":"RATE_LIMITED","message":"x","retryAfterSeconds":60}}' } ] });

async function openChart (kind: HostKind, more: any = {}, args: any = chartArgs): Promise<OpenView> {
    const view = await openView (browser, chartHtml, args, { 'structuredContent': chart (), 'content': [] }, { kind, 'call': quiet, ...more });
    await view.frame.waitForFunction (() => document.querySelector ('#plot svg') !== null);
    return view;
}

const said = (view: OpenView, text: string) => view.frame.waitForFunction ((expected: string) => document.querySelector ('.alert-said')?.textContent?.includes (expected), text);
const request = (view: OpenView) => view.frame.locator ('.goes p').innerText ();
const sendButton = (view: OpenView) => view.frame.getByRole ('button', { 'name': 'Send to chat' });
const priceInput = (view: OpenView, index = 0) => view.frame.locator ('.alert-box input').nth (index);

for (const kind of [ 'claude', 'chatgpt', 'chatgpt-old' ] as const) {
    test ('M3: chart in ' + kind + ': a line is dragged and the request goes to the chat, saving nothing', options, async () => {
        const view = await openChart (kind);
        const button = view.frame.locator ('#alert-new');
        assert.equal (await view.frame.locator ('.alert-line').count (), 0);
        await button.click ();
        const start = Number (await priceInput (view).inputValue ());
        const knob = await view.frame.locator ('.alert-knob').boundingBox ();
        await view.page.mouse.move (knob.x + 5, knob.y + 5);
        await view.page.mouse.down ();
        await view.page.mouse.move (knob.x + 5, knob.y - 15, { 'steps': 4 });
        // a live update in the middle of the drag redraws the whole plot
        await view.frame.evaluate (() => window.dispatchEvent (new Event ('resize')));
        await view.page.mouse.move (knob.x + 5, knob.y - 55, { 'steps': 6 });
        await view.page.mouse.up ();
        const moved = Number (await priceInput (view).inputValue ());
        assert.ok (moved > start, start + ' -> ' + moved);
        const text = await view.frame.locator ('.goes p').innerText ();
        assert.match (text, new RegExp ('^Create a CCXT alert: tell me every time BTC/USDT on binance trades (above|below) ' + String (moved).replace ('.', '\\.') + '\\. It is [0-9.]+ now\\.'));
        await view.frame.getByRole ('button', { 'name': 'Send to chat' }).click ();
        await said (view, 'not saved until you agree');
        assert.deepEqual (view.messages, [ text ]);
        assert.equal (await view.frame.locator ('.alert-line').count (), 0);
        assert.equal (h.api.calls ('POST', /\/alerts$/).length, 1, 'only the one made before');
        assert.deepEqual (view.errors, []);
        await view.close ();
    });
}

test ('M3: chart: a range makes two rules, and typed prices are taken exactly', options, async () => {
    const view = await openChart ('claude');
    await view.frame.locator ('#alert-new').click ();
    await view.frame.getByRole ('button', { 'name': 'Range' }).click ();
    assert.equal (await view.frame.locator ('.alert-line').count (), 2);
    await priceInput (view, 0).fill ('123,456.78');
    await priceInput (view, 0).press ('Tab');
    await priceInput (view, 1).fill ('90000,5');
    await priceInput (view, 1).press ('Tab');
    assert.match (await view.frame.locator ('.goes p').innerText (), /trades above 123456\.78, and every time it trades below 90000\.5\./);
    await priceInput (view, 1).fill ('nonsense');
    await priceInput (view, 1).press ('Tab');
    assert.equal (await priceInput (view, 1).inputValue (), '90000.5');
    await view.close ();
});

test ('M3: chart: an app that refuses or never answers gets the text to copy, and nothing claims to be sent', options, async () => {
    for (const kind of [ 'silent', 'refusing' ] as const) {
        const view = await openChart (kind);
        await view.frame.evaluate (() => { (window as any).ccxtAlerts.timeouts.unasked = 200; });
        await view.frame.locator ('#alert-new').click ();
        await view.frame.getByRole ('button', { 'name': 'Send to chat' }).click ();
        await view.frame.waitForSelector ('.copybox textarea');
        assert.match (await view.frame.locator ('.copybox textarea').inputValue (), /^Create a CCXT alert/);
        assert.doesNotMatch (await view.frame.locator ('.alert-said').innerText (), /Sent/);
        await view.close ();
    }
});

test ('M3: chart: on a phone a tap places the line and every target is 44 px high', options, async () => {
    const view = await openChart ('claude', { 'width': 390, 'touch': true });
    await view.frame.locator ('#alert-new').tap ();
    const plot = await view.frame.locator ('#plot svg').boundingBox ();
    const before = await priceInput (view).inputValue ();
    await view.page.touchscreen.tap (plot.x + 60, plot.y + 40);
    assert.notEqual (await priceInput (view).inputValue (), before);
    for (const selector of [ '#alert-new', '.alert-box button', '.alert-box input' ]) {
        for (const box of await view.frame.locator (selector).evaluateAll ((nodes: Element[]) => nodes.map ((node) => node.getBoundingClientRect ().height))) {
            assert.ok (box >= 43.5, selector + ' ' + box);
        }
    }
    assert.ok (await view.frame.evaluate (() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'nothing sticks out');
    await view.close ();
    const panel = await openPanel ('claude', undefined, { 'width': 390, 'touch': true });
    await key (panel, 'open:' + alertId).tap ();
    for (const box of await panel.frame.locator ('button:visible').evaluateAll ((nodes: Element[]) => nodes.map ((node) => node.getBoundingClientRect ().height))) {
        assert.ok (box >= 43.5, String (box));
    }
    assert.ok (await panel.frame.evaluate (() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'nothing sticks out');
    await panel.close ();
});

test ('M3: chart: a chart of the past offers no alert', options, async () => {
    const view = await openChart ('claude', {}, { ...chartArgs, 'since': '2020-01-01T00:00:00Z' });
    await view.frame.evaluate (() => { (window as any).ccxtLive.config.now = () => Date.now () + 1e12; });
    await view.frame.evaluate (() => window.dispatchEvent (new Event ('resize')));
    await view.setNow ({ 'structuredContent': chart (), 'content': [] });
    await view.frame.waitForFunction (() => (document.getElementById ('alert-new') as any).hidden === true);
    await view.close ();
});

// ---- order book and price board ----

const WAIT = 'Check the rule with preview_alert, show it to me, and save it after I say yes. Use my usual destination, or ask me for one.';

async function openBook (kind: HostKind, more: any = {}, args: any = { 'exchange': 'binance', 'symbol': 'BTC/USDT', 'limit': 50 }): Promise<OpenView> {
    const view = await openView (browser, bookHtml, args, { 'structuredContent': bookPayload (), 'content': [] }, { kind, 'call': quiet, ...more });
    await view.frame.waitForSelector ('#ladder tbody tr');
    return view;
}

async function openTickers (kind: HostKind, more: any = {}, payload: any = tickersPayload (), args: any = { 'exchange': 'binance' }): Promise<OpenView> {
    const view = await openView (browser, tickersHtml, args, { 'structuredContent': payload, 'content': [] }, { kind, 'call': quiet, ...more });
    await view.frame.waitForSelector ('#board tr, #board .single');
    return view;
}

for (const kind of [ 'claude', 'chatgpt', 'chatgpt-old' ] as const) {
    test ('M3: order book in ' + kind + ': a level becomes a request in the chat, saving nothing', options, async () => {
        const view = await openBook (kind);
        const { bids, asks } = bookPayload ();
        const rows = view.frame.locator ('#ladder table');
        await rows.nth (0).locator ('tbody tr').nth (3).click ();
        assert.equal (await view.frame.locator ('.alert-picked').count (), 0, 'a press picks nothing before the button');
        await view.frame.locator ('#alert-new').click ();
        assert.equal (await sendButton (view).isDisabled (), true, 'nothing is picked yet');
        await rows.nth (1).locator ('tbody tr').nth (4).click ();
        assert.match (await request (view), new RegExp ('trades above ' + String (asks[4][0]).replace ('.', '\\.') + '\\.'));
        await rows.nth (0).locator ('tbody tr').nth (3).click ();
        const text = 'Create a CCXT alert: tell me every time BTC/USDT on binance trades below ' + bids[3][0] + '. The middle of the order book is 94250 now. ' + WAIT;
        assert.equal (await request (view), text);
        assert.equal (await view.frame.locator ('.alert-picked').count (), 1);
        assert.equal (await view.frame.locator ('.alert-line').count (), 1);
        await sendButton (view).click ();
        await said (view, 'not saved until you agree');
        assert.deepEqual (view.messages, [ text ]);
        assert.equal (await view.frame.locator ('.alert-line, .alert-picked, .picking').count (), 0);
        assert.equal (h.api.calls ('POST', /\/alerts$/).length, 1, 'only the one made before');
        assert.deepEqual (view.errors, []);
        await view.close ();
    });

    test ('M3: price board in ' + kind + ': a row, a side and a price become a request in the chat, saving nothing', options, async () => {
        const view = await openTickers (kind);
        await view.frame.locator ('#alert-new').click ();
        await view.frame.locator ('tr[data-key="ETH/USDT"]').click ();
        assert.equal (await priceInput (view).inputValue (), '', 'the price of now would be true already');
        assert.equal (await priceInput (view).getAttribute ('placeholder'), 'now 3312.45');
        assert.equal (await sendButton (view).isDisabled (), true);
        const pressed = () => view.frame.locator ('.alert-box [aria-pressed="true"]').innerText ();
        await priceInput (view).fill ('3,000.5');
        assert.equal (await pressed (), 'Below', 'the side follows the price');
        await view.frame.getByRole ('button', { 'name': 'Above' }).click ();
        assert.match (await request (view), /trades above 3000\.5\./, 'until the person picks one');
        await view.frame.getByRole ('button', { 'name': 'Below' }).click ();
        const text = 'Create a CCXT alert: tell me every time ETH/USDT on binance trades below 3000.5. It is 3312.45 now. ' + WAIT;
        assert.equal (await request (view), text);
        await sendButton (view).click ();
        await said (view, 'not saved until you agree');
        assert.deepEqual (view.messages, [ text ]);
        assert.equal (await view.frame.locator ('.alert-picked, .picking').count (), 0);
        assert.equal (h.api.calls ('POST', /\/alerts$/).length, 1, 'only the one made before');
        assert.deepEqual (view.errors, []);
        await view.close ();
    });
}

test ('M3: order book: the keyboard alone picks a level, and new data in the middle of a press does not lose it', options, async () => {
    const view = await openBook ('claude');
    const { bids, asks } = bookPayload ();
    await view.frame.locator ('#alert-new').focus ();
    await view.page.keyboard.press ('Enter');
    await view.frame.locator ('#plot svg').focus ();
    await view.page.keyboard.press ('ArrowRight');
    await view.page.keyboard.press ('ArrowRight');
    await view.page.keyboard.press ('Enter');
    assert.equal (await priceInput (view).inputValue (), String (asks[1][0]));
    const row = await view.frame.locator ('#ladder table').nth (0).locator ('tbody tr').nth (2).boundingBox ();
    await view.page.mouse.move (row.x + 20, row.y + 8);
    await view.page.mouse.down ();
    const next = bookPayload ();
    next.bids = next.bids.map (([ price, amount ]: number[]) => [ price + 1, amount ]);
    await view.setNow ({ 'structuredContent': next, 'content': [] });
    await view.frame.waitForFunction ((text: string) => document.querySelector ('#ladder tbody td')?.textContent?.replace (',', '') === text, next.bids[0][0].toFixed (1));
    await view.page.mouse.up ();
    assert.equal (await priceInput (view).inputValue (), String (bids[2][0]), 'the level that was pressed');
    await priceInput (view).focus ();
    await priceInput (view).fill ('100000');
    await view.page.keyboard.press ('Tab');
    await view.page.keyboard.press ('Enter');
    await said (view, 'Sent');
    assert.match (view.messages[0], /trades above 100000\./);
    assert.equal (await view.frame.evaluate (() => document.activeElement?.id), 'alert-new', 'the focus is not lost');
    await view.close ();
});

test ('M3: price board: the keyboard alone picks a row, a sort keeps it marked, and one market needs no choice', options, async () => {
    const view = await openTickers ('claude');
    await view.frame.locator ('#alert-new').focus ();
    await view.page.keyboard.press ('Enter');
    await view.frame.locator ('tr[data-key]').first ().focus ();
    await view.page.keyboard.press ('ArrowDown');
    await view.page.keyboard.press ('Enter');
    await view.page.keyboard.type ('4000');
    assert.match (await request (view), /ETH\/USDT on binance trades above 4000\./);
    await view.frame.getByRole ('button', { 'name': /24h change/ }).click ();
    assert.equal (await view.frame.locator ('.alert-picked').getAttribute ('data-key'), 'ETH/USDT');
    const next = tickersPayload ();
    next.tickers[1].last = 3333;
    await view.setNow ({ 'structuredContent': next, 'content': [] });
    await view.frame.waitForFunction (() => document.querySelector ('.goes p')?.textContent?.includes ('It is 3333 now'));
    assert.equal (await priceInput (view).inputValue (), '4000');
    await view.frame.locator ('.alert-box select').selectOption ('PEPE/USDT');
    assert.equal (await priceInput (view).getAttribute ('placeholder'), 'now 0.00001234');
    await view.close ();
    const payload = tickersPayload ();
    const single = await openTickers ('claude', {}, { ...payload, 'symbols': [ 'BTC/USDT' ], 'tickers': payload.tickers.slice (0, 1) });
    await single.frame.locator ('#alert-new').click ();
    assert.equal (await single.frame.locator ('.alert-box select').isVisible (), false);
    await priceInput (single).fill ('90000');
    assert.match (await request (single), /BTC\/USDT on binance trades below 90000\./);
    await single.close ();
});

test ('M3: order book and price board: an app that takes no message gets the text to copy, which live data does not remove', options, async () => {
    for (const open of [ openBook, openTickers ]) {
        const view = await open ('refusing');
        await view.frame.locator ('#alert-new').click ();
        await view.frame.locator ((open === openBook) ? '#ladder tbody tr' : 'tr[data-key]').first ().click ();
        await priceInput (view).fill ('90000');
        const text = await request (view);
        await sendButton (view).click ();
        await view.frame.waitForSelector ('.copybox textarea');
        await view.setNow ({ 'structuredContent': (open === openBook) ? bookPayload () : tickersPayload (), 'content': [] });
        await view.page.waitForTimeout (100);
        assert.equal (await view.frame.locator ('.copybox textarea').inputValue (), text);
        assert.deepEqual (view.messages, []);
        await view.close ();
    }
});

test ('M3: order book and price board: on a phone every target is 44 px high, a tap picks, a scroll does not', options, async () => {
    for (const open of [ openBook, openTickers ]) {
        const view = await open ('claude', { 'width': 390, 'touch': true });
        await view.frame.locator ('#alert-new').tap ();
        const row = view.frame.locator ((open === openBook) ? '#ladder tbody tr' : 'tr[data-key]');
        await row.first ().dispatchEvent ('pointerdown', { 'button': 0, 'clientX': 50, 'clientY': 300 });
        await view.frame.evaluate (() => window.dispatchEvent (new PointerEvent ('pointercancel')));
        await view.frame.evaluate (() => window.dispatchEvent (new PointerEvent ('pointerup', { 'clientX': 50, 'clientY': 300 })));
        assert.equal (await view.frame.locator ('.alert-picked').count (), 0);
        await row.nth (1).tap ();
        assert.equal (await view.frame.locator ('.alert-picked').count (), 1);
        for (const selector of [ '#alert-new', '.alert-box button', '.alert-box input', '.alert-box select', '.picking tbody tr' ]) {
            for (const box of await view.frame.locator (selector).evaluateAll ((nodes: Element[]) => nodes.map ((node) => node.getBoundingClientRect ().height))) {
                assert.ok (box >= 43.5, selector + ' ' + box);
            }
        }
        assert.ok (await view.frame.evaluate (() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'nothing sticks out');
        await view.close ();
    }
});

test ('M3: order book and price board: nothing to watch, or a request of its own parameters, offers no alert', options, async () => {
    const hidden = (view: OpenView) => view.frame.locator ('#alert-new').isHidden ();
    const views = [
        await openView (browser, bookHtml, {}, { 'structuredContent': { ...bookPayload (), 'bids': [], 'asks': [] }, 'content': [] }, { 'kind': 'claude', 'call': quiet }),
        await openBook ('claude', {}, { 'exchange': 'binance', 'symbol': 'BTC/USDT', 'params': { 'x': 1 } }),
        await openTickers ('claude', {}, tickersPayload (), { 'exchange': 'binance', 'params': { 'x': 1 } }),
    ];
    await views[0].frame.waitForSelector ('.empty');
    for (const view of views) {
        assert.equal (await hidden (view), true);
        assert.deepEqual (view.errors, []);
        await view.close ();
    }
});

test ('M3: "Send to chat" reports the view and the shape, and nothing of the request', options, async () => {
    const analytics = withAlerts (withViewAnalytics (readUiAsset, { 'host': 'https://ph.example', 'token': 'phc_x' }), { 'button': true, 'internalTest': true });
    const cases: [ string, any, string, string, (view: OpenView) => Promise<void> ][] = [
        [ 'chart.html', chart (), 'chart', 'range', async (view) => view.frame.getByRole ('button', { 'name': 'Range' }).click () ],
        [ 'orderbook.html', bookPayload (), 'orderbook', 'level', async (view) => priceInput (view).fill ('91234') ],
        [ 'tickers.html', tickersPayload (), 'tickers', 'level', async (view) => {
            await view.frame.locator ('.alert-box select').selectOption ('ETH/USDT');
            await priceInput (view).fill ('91234');
        } ],
    ];
    for (const [ file, payload, name, shape, pick ] of cases) {
        const view = await openView (browser, renderView (file, analytics), {}, { 'structuredContent': payload, 'content': [] }, { 'kind': 'claude', 'call': quiet });
        await view.frame.waitForSelector ('#alert-new:not([hidden])');
        await view.frame.evaluate (() => {
            (window as any).beacons = [];
            navigator.sendBeacon = (to: any, body: any) => (window as any).beacons.push ([ to, body ]) > 0;
        });
        await view.frame.locator ('#alert-new').click ();
        await pick (view);
        await sendButton (view).click ();
        await said (view, 'Sent');
        const beacons = await view.frame.evaluate (() => (window as any).beacons);
        assert.equal (beacons.length, 1, file);
        const { event, properties } = JSON.parse (beacons[0][1]);
        assert.deepEqual ([ beacons[0][0], event, properties ], [ 'https://ph.example/i/v0/e/', 'alert_send_clicked', { '$process_person_profile': false, '$geoip_disable': true, '$lib': 'ccxt-mcp-view', 'internal_test': true, 'view': name, shape } ]);
        await view.close ();
    }
});

test ('M3: a tap picks and never presses what the picked level or row pushes under the finger', options, async () => {
    for (const open of [ openBook, openTickers ]) {
        for (const width of [ 320, 390, 430 ]) {
            for (const nth of [ 0, 1, 2, 3 ]) {
                const view = await open ('claude', { width, 'touch': true });
                await view.frame.locator ('#alert-new').tap ();
                await view.frame.locator ((open === openBook) ? '#ladder tbody tr' : 'tr[data-key]').nth (nth).tap ({ 'position': { 'x': 50, 'y': 10 } });
                await view.page.waitForTimeout (50);
                const where = open.name + ' ' + width + ' ' + nth;
                assert.deepEqual (view.messages, [], where);
                assert.equal (await view.frame.locator ('.alert-box').isVisible (), true, where);
                assert.equal (await view.frame.locator ('.alert-picked').count (), 1, where);
                await view.close ();
            }
        }
    }
});

test ('M3: chart: a live price on the other side of the line changes the request, which is what is sent', options, async () => {
    const view = await openChart ('claude');
    const last = chart ().candles.at (-1)[4];
    await view.frame.locator ('#alert-new').click ();
    await priceInput (view).fill (String (Math.round (last + 100)));
    assert.match (await request (view), /trades above/, 'while it is typed');
    const next = chart ();
    next.candles.at (-1)[4] = last + 500;
    next.candles.at (-1)[2] = last + 600;
    await view.setNow ({ 'structuredContent': next, 'content': [] });
    await view.frame.waitForFunction ((now: string) => document.querySelector ('.goes p')?.textContent?.includes ('It is ' + now + ' now'), String (last + 500));
    assert.match (await request (view), /trades below/);
    await view.close ();
});

test ('M3: typed prices: thousands never start with a 0, and a doubtful one says how it was read', options, async () => {
    const cases: [ string, string | undefined, string ][] = [
        [ '0,612', '0.612', 'Read as 0.612' ], [ '0,65', '0.65', 'Read as 0.65' ], [ '1,234', '1234', 'Read as 1234' ], [ '90.000', '90', 'Read as 90' ],
        [ '1.234,5', '1234.5', 'Read as 1234.5' ], [ '1.234.567', '1234567', 'Read as 1234567' ], [ '90,000.5', '90000.5', 'Read as 90000.5' ], [ '0.65', '0.65', '' ], [ '90 000', '90000', '' ],
        [ '0', undefined, '' ], [ '-5', undefined, '' ], [ '1,23,4', undefined, '' ],
    ];
    const view = await openBook ('claude');
    await view.frame.locator ('#alert-new').click ();
    for (const [ typed, price, read ] of cases) {
        await priceInput (view).fill (typed);
        assert.equal (/trades (?:above|below) ([0-9.]+)\. /.exec (await request (view))?.[1], price, typed);
        assert.equal (await view.frame.locator ('.alert-row small').textContent (), read, typed);
    }
    await view.close ();
    const drawn = await openChart ('claude');
    await drawn.frame.locator ('#alert-new').click ();
    await priceInput (drawn).fill ('0,612');
    assert.match (await request (drawn), /trades below 0\.612\. /);
    await drawn.close ();
});

test ('M3: price board: another market forgets the side that was chosen for the first', options, async () => {
    const view = await openTickers ('claude');
    await view.frame.locator ('#alert-new').click ();
    const market = view.frame.locator ('.alert-box select');
    await market.selectOption ('BTC/USDT');
    await view.frame.getByRole ('button', { 'name': 'Below' }).click ();
    await priceInput (view).fill ('90000');
    await market.selectOption ('ETH/USDT');
    await priceInput (view).fill ('4000');
    assert.match (await request (view), /ETH\/USDT on binance trades above 4000\./);
    await view.close ();
});

test ('M3: panel: a fresh alert says where it stands, then looks again by itself until it is watched', options, async () => {
    h.api.starting.add ('ETH/USDT');
    h.api.starting.add ('BTC/USDT');
    const made = await tool (url, 'legacy', 'create_alert', { 'kind': 'price', 'exchange': 'binance', 'symbol': 'ETH/USDT', 'condition': 'crosses_above', 'value': '4000' });
    const nowhere = await openPanel ('claude', made.result);
    assert.equal (await nowhere.frame.locator ('.state').first ().innerText (), 'Nowhere to send yet', 'not "No data"');
    await nowhere.close ();
    const view = await openPanel ('claude');
    assert.equal (await view.frame.locator ('.state').first ().innerText (), 'Starting');
    h.api.starting.clear ();
    await view.frame.waitForFunction (() => document.querySelector ('.state')?.textContent === 'Watching', undefined, { 'timeout': 8000 });
    const calls = view.calls.length;
    await view.page.waitForTimeout (5500);
    assert.equal (view.calls.length, calls, 'and then it stops');
    await view.close ();
});

test ('M3: panel: a change that worked is shown even when the lists did not come with the answer', options, async () => {
    const halfway = async (name: string, args: any) => {
        h.api.refuseGets = args.action !== 'history';
        const answer = await call (name, args);
        h.api.refuseGets = false;
        return answer;
    };
    const view = await openPanel ('claude', undefined, { 'call': halfway });
    await key (view, 'pause:' + alertId).click ();
    await status (view, 'Paused. The list could not be loaded again');
    assert.equal (await view.frame.locator ('.state').first ().innerText (), 'Paused');
    assert.equal (await key (view, 'pause:' + alertId).innerText (), 'Resume');
    await key (view, 'pause:' + alertId).click ();
    await status (view, 'Resumed. The list');
    assert.equal (await key (view, 'pause:' + alertId).innerText (), 'Pause');
    const place = [ ...h.api.owners[0].destinations.keys () ][0];
    await key (view, 'remove:' + place).click ();
    await key (view, 'remove:' + place + ':yes').click ();
    await status (view, 'Removed. The list');
    assert.equal (await key (view, 'remove:' + place).count (), 0);
    await key (view, 'delete:' + alertId).click ();
    await key (view, 'delete:' + alertId + ':yes').click ();
    await status (view, 'Deleted. The list');
    assert.equal (await key (view, 'delete:' + alertId).count (), 0);
    assert.equal (h.api.owners[0].alerts.size, 0);
    assert.deepEqual (view.errors, []);
    await view.close ();
});

test ('M3: panel: the history of an open alert loads when the pass comes after the data', options, async () => {
    const result = { ...await show () };
    result.structuredContent.focus = alertId;
    const { _meta } = result;
    const view = await openPanel ('claude', { ...result, '_meta': undefined });
    assert.match (await view.frame.locator ('.detail').innerText (), /Ask in the chat what fired/);
    await view.frame.evaluate ((meta: any) => {
        // what ChatGPT does: the _meta of the first answer is there a moment later
        (window as any).openai = { 'toolResponseMetadata': meta };
        window.dispatchEvent (new Event ('openai:set_globals'));
    }, _meta);
    await view.frame.waitForFunction (() => document.querySelector ('.detail')?.textContent?.includes ('It has not fired'));
    await view.close ();
});

test ('M3: panel: an alert that was saved while its lists failed is not an empty panel', options, async () => {
    h.api.refuseGets = true;
    const made = await tool (url, 'legacy', 'create_alert', { 'alertsId': alertsId, 'kind': 'price', 'exchange': 'binance', 'symbol': 'ETH/USDT', 'condition': 'crosses_above', 'value': '4000' });
    h.api.refuseGets = false;
    const view = await openView (browser, panelHtml, {}, made.result, { 'kind': 'claude', call });
    await view.frame.waitForFunction (() => document.body.innerText.includes ('The alert is saved'));
    assert.doesNotMatch (await view.frame.locator ('body').innerText (), /No alerts/);
    assert.deepEqual (view.errors, []);
    await view.close ();
});

test ('M3: panel: after "Delete everything" and "Replace my ID" it names the connector\'s settings, and small print wraps', options, async () => {
    const view = await openPanel ('claude', undefined, { 'width': 320, 'touch': true });
    await view.frame.evaluate (() => {
        const small = document.querySelector ('.row small') as any;
        small.textContent = 'W'.repeat (200);
    });
    assert.ok (await view.frame.evaluate (() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'small print wraps');
    await key (view, 'replace:ask').click ();
    await key (view, 'replace').click ();
    await view.frame.waitForSelector ('.notice textarea');
    assert.match (await view.frame.locator ('.notice').innerText (), /settings of this connector, replace it there too/);
    await key (view, 'everything:ask').click ();
    await key (view, 'everything').click ();
    await view.frame.waitForFunction (() => document.body.innerText.includes ('Everything was deleted'));
    assert.match (await view.frame.locator ('.none').innerText (), /settings of this connector, remove it there first/);
    await view.close ();
});
