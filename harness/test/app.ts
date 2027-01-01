// Drives the real desktop app with a scripted model, live market data and paper money.
// APP=<path> tests a packaged build instead of the source.
// Run with: npm run test:app (on a Linux server: xvfb-run -a npm run test:app)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';
import { mockModel } from './mock-model';
import { proxyServer } from './proxy-server';

const shots = process.env.SHOTS;
const id = (last: string[], i = -1) => JSON.parse(last.at(i)!).id;

const SPREAD_CODE = `function onTick(ctx) {
  const { params: p, state } = ctx;
  if (!state.stocked) {
    // Selling on one exchange while buying on the other needs coins on both from the start.
    state.stocked = true;
    state.last = ctx.now;
    ctx.log('Buying a starting stock of ' + p.assets.join(', ') + ' on both exchanges.');
    return { metrics: { signal: 'stocking up' }, orders: p.assets.flatMap((a) => [['Paper OKX', '_okx'], ['Paper KuCoin', '_kucoin']].map(([account, id]) => ({ account, symbol: a + '/USDT', side: 'buy', type: 'market', amount: p.stockUsd / ctx.data[a + id].asks[0][0], reason: 'Starting stock' }))) };
  }
  const metrics = {};
  let best = null;
  for (const asset of p.assets) {
    const a = ctx.data[asset + '_okx'], b = ctx.data[asset + '_kucoin'];
    const okxToKucoin = (b.bids[0][0] / a.asks[0][0] - 1) * 10000 - p.feesBps;
    const kucoinToOkx = (a.bids[0][0] / b.asks[0][0] - 1) * 10000 - p.feesBps;
    const net = Math.max(okxToKucoin, kucoinToOkx);
    metrics[asset + '_net'] = net;
    if (!best || net > best.net) best = { asset, net, buyOkx: okxToKucoin > kucoinToOkx, price: a.asks[0][0] };
  }
  metrics.signal = 'waiting for an edge';
  if (best.net < p.minNetBps || ctx.now - state.last < 15000) return { metrics };
  const [from, to] = best.buyOkx ? ['Paper OKX', 'Paper KuCoin'] : ['Paper KuCoin', 'Paper OKX'];
  const amount = p.tradeUsd / best.price;
  if ((ctx.accounts[to].balances[best.asset]?.free ?? 0) < amount) return { metrics: { ...metrics, signal: 'out of ' + best.asset + ' to sell' } };
  state.last = ctx.now;
  const reason = best.asset + ' gap is ' + best.net.toFixed(1) + ' bps after fees';
  ctx.log(reason);
  return { metrics: { ...metrics, signal: 'trading ' + best.asset }, orders: [['buy', from], ['sell', to]].map(([side, account]) => ({ account, symbol: best.asset + '/USDT', side, type: 'market', amount, reason })) };
}`;

const mock = await mockModel({
  'check your work': [
    { calls: [{ name: 'panel_save', args: { title: 'Too tall', html: '<div style="height:700px;background:linear-gradient(var(--up),var(--down))">Tall</div>' } }, { name: 'panel_save', args: { title: 'Nothing', html: '<script>1</script>' } }] },
    { calls: [{ name: 'layout_set', args: { mode: 'replace', widgets: [{ kind: 'chart', props: { exchange: 'okx', symbol: 'BTC/USDT' }, x: 0, y: 0, w: 6, h: 10 }, { kind: 'panel', props: { id: 'too-tall' }, x: 6, y: 0, w: 3, h: 6 }, { kind: 'panel', props: { id: 'nothing' }, x: 9, y: 0, w: 3, h: 6 }, { kind: 'orders', x: 0, y: 40, w: 12, h: 24 }] } }] },
    { calls: [{ name: 'screen_look', args: {} }] },
    { text: 'I checked the screen.' },
  ],
  'order of 100 USD': [
    { calls: [{ name: 'order_place', args: { orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'buy', type: 'limit', amount: 0.01, price: 10_000, reason: 'You asked for it' }] } }] },
    { calls: [{ name: 'limits_open', args: { account: 'Paper OKX', limit: 'maxOrderUsd', needed: '$100 per order', reason: 'You asked for a $100 order. This account allows $50 per order.' } }] },
    { calls: [{ name: 'order_place', args: { orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'buy', type: 'limit', amount: 0.01, price: 10_000, reason: 'You asked for it' }] } }] },
    { text: 'The $100 order is in.' },
  ],
  'watchlist on the right': [
    { calls: [
      { name: 'app_files', args: { file: 'layouts/mine.json', text: JSON.stringify({ name: 'Mine', sidebar: { side: 'right', width: 280, items: ['workspaces', { widget: 'watchlist', title: 'My coins', props: { markets: [{ exchange: 'okx', symbol: 'BTC/USDT' }, { exchange: 'okx', symbol: 'ETH/USDT' }] } }, { widget: 'portfolio', title: 'Accounts', height: 300 }] }, top: { items: ['logo', 'totals', 'space', 'alerts'] }, chat: { side: 'left', size: 380 } }) } },
      { name: 'app_files', args: { file: 'settings.json', text: '{"theme":"midnight","layout":"mine"}' } },
    ] },
    { text: 'Your watchlist is on the right now.' },
  ],
  'arbitrage desk': [
    { calls: [{ name: 'playbook_read', args: { name: 'arbitrage' } }, { name: 'market_scan', args: { kind: 'arbitrage', exchanges: ['okx', 'kucoin', 'bitget'], symbols: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'], sizeUsd: 1000 } }] },
    { calls: [{ name: 'strategy_save', args: {
      name: 'OKX and KuCoin spread', description: 'Compares both order books and trades only when the gap is larger than both fees.', accounts: ['Paper OKX', 'Paper KuCoin'], everySeconds: 2,
      inputs: ['BTC', 'ETH', 'SOL'].flatMap((a) => ['okx', 'kucoin'].map((e) => ({ id: `${a}_${e}`, kind: 'book', exchange: e, symbol: `${a}/USDT` }))),
      params: { assets: ['BTC', 'ETH', 'SOL'], feesBps: 25, minNetBps: 2, stockUsd: 1000, tradeUsd: 300 }, code: SPREAD_CODE,
    } }] },
    { calls: [{ name: 'strategy_control', args: (r: string[]) => ({ id: id(r), action: 'start' }) }] },
    { calls: [
      { name: 'layout_set', args: (r: string[]) => ({ mode: 'replace', widgets: [
        { kind: 'arbitrage', props: { symbols: ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'XRP/USDT', 'DOGE/USDT'], exchanges: ['okx', 'kucoin', 'bitget'], sizeUsd: 1000 }, x: 0, y: 0, w: 8, h: 7 },
        { kind: 'portfolio', x: 8, y: 0, w: 4, h: 7 },
        { kind: 'chart', props: { exchange: 'okx', symbol: 'BTC/USDT', timeframe: '15m' }, x: 0, y: 7, w: 5, h: 8 },
        { kind: 'metric', title: 'Gap after fees, basis points', props: { strategy: id(r), keys: ['BTC_net', 'ETH_net', 'SOL_net'] }, x: 5, y: 7, w: 4, h: 8 },
        { kind: 'strategy', props: { id: id(r) }, x: 9, y: 7, w: 3, h: 8 },
        { kind: 'orders', x: 0, y: 15, w: 8, h: 6 }, { kind: 'news', x: 8, y: 15, w: 4, h: 6 },
      ] }) },
      { name: 'watch_set', args: { name: 'BTC falls 3% in an hour', condition: { kind: 'move', exchange: 'okx', symbol: 'BTC/USDT', pct: 3, minutes: 60 }, action: 'notify' } },
    ] },
    { text: 'The workspace is built and the strategy is running on paper.\n\nI started with a stock of $1,000 of each coin on both exchanges, because selling on one while buying on the other needs coins on both. After that it trades $300 at a time, **only when the gap beats both fees by 2 basis points**. Most of the time it will wait: gaps are usually about the size of the fees.\n\nI also set an alert for a 3% BTC drop within an hour.' },
  ],
  'hooks please': [
    { calls: [
      { name: 'hook_save', args: { name: 'Nothing new after 22:00', description: 'Blocks orders that open a trade between 22:00 and 07:00.', events: ['before_order'], code: "function onEvent(ctx) {\n  if (ctx.hour >= 22 || ctx.hour < 7) return { block: 'no new trades at night' };\n}" } },
      { name: 'hook_save', args: { name: 'Log every fill', description: 'Adds each fill to logs/my-fills.csv, with the time and the price.', events: ['order_filled'], code: "function onEvent(ctx) {\n  const o = ctx.order;\n  return { files: [{ name: 'my-fills.csv', header: ['date', 'market', 'side', 'amount', 'price'], row: [ctx.date, o.symbol, o.side, o.filled, o.average] }] };\n}" } },
    ] },
    { text: 'Both hooks are on.' },
  ],
  'trend please': [
    { calls: [{ name: 'strategy_save', args: {
      name: 'ETH trend', description: 'Holds ETH while the short average is above the long one.', accounts: ['Paper OKX'], everySeconds: 60, params: { fast: 12, slow: 48 },
      inputs: [{ id: 'eth', kind: 'candles', exchange: 'okx', symbol: 'ETH/USDT', timeframe: '1h', limit: 120 }],
      code: "function onTick(ctx) {\n  const c = closes(ctx.data.eth), a = ctx.accounts['Paper OKX'], held = a.balances.ETH?.total ?? 0;\n  const fast = sma(c, ctx.params.fast), slow = sma(c, ctx.params.slow);\n  if (!slow) return;\n  if (fast > slow && held * c.at(-1) < 100) return { orders: [{ account: 'Paper OKX', symbol: 'ETH/USDT', side: 'buy', type: 'market', amount: 2000 / c.at(-1) }] };\n  if (fast < slow && held * c.at(-1) >= 100) return { orders: [{ account: 'Paper OKX', symbol: 'ETH/USDT', side: 'sell', type: 'market', amount: held }] };\n}",
    } }] },
    { calls: [
      { name: 'strategy_backtest', args: (r: string[]) => ({ id: id(r), days: 180 }) },
      { name: 'layout_set', args: (r: string[]) => ({ mode: 'add', widgets: [{ kind: 'strategy', props: { id: id(r) }, x: 0, y: 40, w: 6, h: 16 }] }) },
    ] },
    { text: 'Backtested over 180 days.' },
  ],
  'custom panel': [
    { calls: [{ name: 'panel_save', args: { title: 'BTC premium', html: `<h2>KuCoin over OKX</h2><div id="now" style="font-size:26px">…</div><p id="net" class="muted"></p><button id="buy">Buy 0.001 BTC on paper</button><script>
      let a, b; const draw = () => { if (a && b) document.getElementById('now').textContent = desk.number((b / a - 1) * 10000, 2) + ' bps'; };
      desk.ticker('okx', 'BTC/USDT', (t) => { a = t.last; draw(); }); desk.ticker('kucoin', 'BTC/USDT', (t) => { b = t.last; draw(); });
      document.getElementById('buy').onclick = () => desk.order({ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 0.001 }).then((r) => { document.getElementById('net').textContent = 'order ' + r[0].status; }, (e) => { document.getElementById('net').textContent = e.message; });
      const tries = [];
      fetch('https://example.com').then(() => tries.push('fetch worked'), () => tries.push('fetch blocked'));
      try { parent.document.title; tries.push('parent readable'); } catch { tries.push('parent blocked'); }
      try { localStorage.length; tries.push('storage'); } catch { tries.push('storage blocked'); }
      const rtc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:3478' }] }); const ice = [];
      rtc.onicecandidate = (e) => e.candidate && ice.push(e.candidate.candidate); rtc.createDataChannel('x'); rtc.createOffer().then((o) => rtc.setLocalDescription(o));
      tries.push(typeof require + typeof process + typeof window.harness);
      setTimeout(() => { document.body.dataset.tries = tries.concat('ice ' + ice.length).join(', '); }, 1500);
    </script>` } }] },
    { calls: [{ name: 'layout_set', args: (r: string[]) => ({ mode: 'add', widgets: [{ kind: 'panel', props: { id: id(r) }, x: 0, y: 0, w: 4, h: 6 }, { kind: 'ticket', props: { exchange: 'okx', symbol: 'ETH/USDT' }, x: 4, y: 0, w: 4, h: 9 }, { kind: 'book', props: { exchange: 'okx', symbol: 'ETH/USDT' }, x: 8, y: 0, w: 4, h: 9 }] }) }] },
    { text: 'Added the panel.' },
  ],
});

const data = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-app-'));
const root = path.join(import.meta.dirname, '..');
const launch = async () => {
  const app = await _electron.launch({ executablePath: process.env.APP, args: [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(process.platform === 'linux' && !process.env.DBUS_SESSION_BUS_ADDRESS ? ['--password-store=basic'] : []), // On a person's Mac every new build would ask for their password. CI has nobody to ask, so it tests the real Keychain.
    ...(process.platform === 'darwin' && !process.env.CI ? ['--use-mock-keychain'] : []), '--force-device-scale-factor=2', ...(process.env.APP ? [] : [root])], cwd: root, env: { ...process.env, HARNESS_DATA: data } as any });
  const page = await app.firstWindow();
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  return { app, page, problems };
};
let { app, page, problems } = await launch();
const shot = async (name: string) => {
  if (!shots) return;
  fs.mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
};
const failed: string[] = [];
const step = async (name: string, work: () => Promise<unknown>) => {
  const t = Date.now();
  try {
    const note = await work();
    console.log(`ok    ${name} (${Date.now() - t} ms)${note ? `: ${note}` : ''}`);
  } catch (e: any) {
    failed.push(name);
    console.log(`FAIL  ${name}: ${e.message.slice(0, 2000)}`);
    await shot(`fail-${failed.length}`).catch(() => {});
    console.log(await page.evaluate(() => window.harness.call('snapshot').then((s) => JSON.stringify([s.notices.slice(-3), s.desks.map((d: any) => [d.name, d.state, d.chat.slice(-3).map((c: any) => c.text)])]))).catch(String));
  }
};

await step('asks once about anonymous counts, and no means no', async () => {
  const no = page.getByRole('button', { name: 'No, send nothing' });
  await no.waitFor();
  await shot('0-usage-question');
  await no.click();
  await no.waitFor({ state: 'detached' });
  const { usage } = await page.evaluate(() => window.harness.call('snapshot').then((s) => s.settings));
  assert.deepEqual(usage, { allowed: false });
});
await step('opens on one text box', async () => {
  await page.getByRole('heading', { name: 'What should this workspace do?' }).waitFor({ timeout: 20_000 });
  assert.equal(await page.getByRole('textbox').count(), 1);
  await page.waitForTimeout(1500);
  await shot('1-start');
});
await step('the first message asks which AI to use, then is sent', async () => {
  await page.getByRole('textbox').fill('Build me an arbitrage desk for the big coins and trade it on paper');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('dialog').waitFor();
  await page.waitForTimeout(400);
  await shot('2-choose-ai');
  await page.getByRole('button', { name: /Custom/ }).click();
  await page.getByLabel('Address').fill(mock.url);
  await page.getByLabel(/^API key/).fill('test-key-123');
  await page.getByRole('button', { name: 'List models' }).click();
  await page.getByRole('button', { name: 'Use this AI' }).click();
  await page.getByText('Build me an arbitrage desk').first().waitFor();
});
await step('the AI builds the workspace and starts the strategy', async () => {
  await page.getByText('only when the gap beats both fees').waitFor({ timeout: 90_000 });
  await page.locator('.widget').nth(6).waitFor();
  await page.getByText('Running', { exact: true }).waitFor();
  await page.locator('.net').first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(12_000);
  await shot('3-desk-dark');
  const bad = await page.locator('.widget .error, .msg.error').allTextContents();
  assert.deepEqual(bad, []);
  return (await page.locator('.metrics').innerText()).replace(/\n/g, ' ');
});
await step('chart tools: draw, move, undo, alert, indicators, history, and the AI is told', async () => {
  const widget = page.locator('.widget').filter({ has: page.locator('.pricechart') });
  await widget.hover();
  await widget.getByRole('button', { name: 'Fill the workspace' }).click();
  await page.locator('.pricechart canvas').first().waitFor();
  await page.waitForTimeout(800);
  const box = (await page.locator('.pricechart').boundingBox())!;
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const;
  const desk = () => page.evaluate(() => (window as any).harness.call('snapshot').then((s: any) => s.desks[0]));
  const drawn = async () => ((await desk()).drawings?.['okx|BTC/USDT'] ?? []) as any[];
  const tool = (name: string) => page.getByRole('toolbar').getByRole('button', { name, exact: true }).click();
  const drag = async (a: readonly [number, number], b: readonly [number, number]) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await page.mouse.move(...b); await page.mouse.up(); await page.waitForTimeout(250); };
  await tool('Trend line');
  await drag(at(0.2, 0.6), at(0.5, 0.35));
  await tool('Horizontal level');
  await page.mouse.click(...at(0.4, 0.5));
  await page.getByLabel('Label').fill('My floor');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  let list = await drawn();
  assert.equal(list[1].label, 'My floor');
  await drag(at(0.75, 0.5), at(0.75, 0.45));
  assert.ok((await drawn())[1].price > list[1].price, 'dragging a level moves it');
  await page.locator('.pricechart').focus();
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  assert.equal((await drawn())[1].price, list[1].price, 'undo');
  await page.mouse.click(...at(0.75, 0.5));
  await page.getByRole('button', { name: 'Let the AI act' }).click();
  await page.getByLabel('What the AI should do').fill('Buy $20 with a stop below');
  await shot('10-let-the-ai-act');
  await page.getByRole('button', { name: 'Set it' }).click();
  await page.getByRole('button', { name: /AI will act/ }).waitFor();
  await page.getByRole('button', { name: /AI will act/ }).click();
  await page.getByRole('button', { name: 'Alert me' }).waitFor();
  await tool('Long or short plan, with stop and target');
  await page.mouse.click(...at(0.6, 0.5));
  await tool('Fibonacci');
  await page.mouse.click(...at(0.05, 0.2));
  await page.mouse.click(...at(0.15, 0.55));
  await page.waitForTimeout(300);
  list = await drawn();
  assert.deepEqual(list.map((d) => [d.kind, d.by]), [['trend', 'user'], ['level', 'user'], ['plan', 'user'], ['fib', 'user']]);
  await page.locator('.pricechart').focus();
  await page.keyboard.press('Escape');
  await shot('11-chart-tools');
  for (const name of ['EMA', 'RSI', 'MACD']) { await page.getByRole('button', { name: /^Indicators/ }).click(); await page.locator('.drop:popover-open > button').filter({ hasText: name }).first().click(); await page.keyboard.press('Escape'); }
  await page.locator('.chart-legend').getByText(/RSI 14 \d/).waitFor();
  const text = () => page.evaluate(() => (window as any).harness.call('snapshot').then((s: any) => s.desks[0].widgets.find((w: any) => w.kind === 'chart').props));
  assert.deepEqual((await text()).indicators.map((i: any) => i.kind), ['ema', 'rsi', 'macd']);
  await page.waitForTimeout(500);
  await shot('12-indicators');
  for (let i = 0; i < 9; i++) await page.getByRole('button', { name: 'Zoom out' }).click();
  await page.waitForTimeout(4000);
  await shot('13-zoomed-out');
  await page.getByRole('button', { name: 'Reset' }).click();
  // Where the drawings are depends on the prices of the day, and a click on one selects it instead.
  for (const [x, y] of [[0.45, 0.25], [0.45, 0.6], [0.6, 0.62], [0.3, 0.62], [0.45, 0.4]]) {
    await page.mouse.click(...at(x, y), { button: 'right' });
    await page.waitForTimeout(200);
    if (await page.getByRole('button', { name: 'Buy or sell at this price' }).isVisible()) break;
    await page.keyboard.press('Escape');
  }
  await shot('14-menu');
  await page.getByRole('button', { name: 'Buy or sell at this price' }).click();
  assert.ok(Number(await page.getByRole('dialog').getByLabel('Price').inputValue()) > 0);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByLabel('Other candle sizes').selectOption('30m');
  await page.locator('.pricechart canvas').first().waitFor();
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('button', { name: 'Heikin Ashi' }).click();
  await page.getByRole('button', { name: 'Log', exact: true }).click();
  await page.waitForTimeout(500);
  await shot('15-view');
  await page.getByRole('button', { name: /^Clear all/ }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  assert.equal((await drawn()).length, 0);
  await page.getByRole('button', { name: 'Back to all widgets' }).click();
  await page.locator('.widget').nth(6).waitFor();
});
await step('strategies keep running with the window closed', async () => {
  const ticks = async () => page.evaluate(() => (window as any).harness.call('snapshot').then((s: any) => s.strategies[0].ticks));
  const before = await ticks();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await page.waitForTimeout(5000);
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), false);
  const after = await ticks();
  assert.ok(after > before, `${before} then ${after}`);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show());
  return `${before} checks before, ${after} after`;
});
await step('a custom panel gets live data and nothing else', async () => {
  await page.getByRole('textbox', { name: 'Message' }).fill('Add a custom panel');
  await page.keyboard.press('Enter');
  await page.getByText('Added the panel.').waitFor({ timeout: 30_000 });
  const frame = page.frameLocator('iframe');
  await frame.getByText(/-?\d+\.\d\d bps/).waitFor({ timeout: 20_000 });
  await frame.locator('body[data-tries]').waitFor({ timeout: 15_000 }); // the panel writes this once its attempts are over
  const tries = await frame.locator('body').getAttribute('data-tries');
  assert.equal(tries, 'parent blocked, storage blocked, undefinedundefinedundefined, fetch blocked, ice 0');
  await page.locator('iframe').scrollIntoViewIfNeeded();
  await shot('4-panel');
});
await step('an order from a panel waits for approval', async () => {
  const frame = page.frameLocator('iframe');
  await frame.getByRole('button').click();
  await page.getByRole('region', { name: 'Needs your decision' }).waitFor();
  await page.getByText('Needs you', { exact: true }).waitFor();
  await shot('5-approval');
  await page.getByRole('button', { name: 'Decline' }).click();
  await frame.getByText('Not approved').waitFor();
  await page.getByRole('region', { name: 'Needs your decision' }).waitFor({ state: 'detached' });
  await frame.getByRole('button').click();
  await page.getByRole('button', { name: 'Approve' }).click();
  await frame.getByText('order filled').waitFor({ timeout: 15_000 });
});
await step('manual ticket', async () => {
  const ticket = page.locator('.ticket');
  await ticket.getByLabel('Amount, ETH').fill('0.05');
  await ticket.locator('button.primary').click();
  await ticket.getByText(/Filled at/).waitFor({ timeout: 15_000 });
  await ticket.getByLabel('Amount, ETH').fill('50');
  await ticket.locator('button.primary').click();
  return (await ticket.locator('.error').innerText()).slice(0, 160);
});
await step('halt stops everything and resume does not restart it', async () => {
  await page.getByRole('button', { name: 'Halt trading' }).click();
  await page.getByRole('button', { name: /Trading is halted/ }).waitFor();
  await page.getByText('Stopped', { exact: true }).waitFor();
  await page.waitForTimeout(500);
  await shot('6-halted');
  await page.getByRole('button', { name: /Trading is halted/ }).click();
  await page.getByRole('button', { name: 'Halt trading' }).waitFor();
  assert.equal(await page.getByText('Running', { exact: true }).count(), 0);
});
await step('settings and a testnet account', async () => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Accounts and limits' }).click();
  await shot('7-accounts');
  await page.getByRole('button', { name: 'Add an account' }).click();
  await page.getByLabel('Exchange or prediction market').fill('binance');
  await page.getByRole('button', { name: 'Testnet', exact: true }).click();
  await page.getByLabel('API key').fill('not-a-real-key');
  await page.getByLabel('Secret').fill('very-secret-value');
  await shot('8-new-account');
  await page.getByRole('button', { name: 'Close' }).last().click();
  await page.keyboard.press('Escape');
});
await step('a paper account for X-Perps with a total-loss stop, which only the count button resets', async () => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Accounts and limits' }).click();
  await page.getByRole('button', { name: 'Add an account' }).click();
  await page.getByLabel('Exchange or prediction market').fill('myokx');
  await page.getByLabel('Starting with').fill('5000');
  assert.equal(await page.getByLabel('Currency').inputValue(), 'USD');
  await page.getByLabel('Close everything after losing, $').fill('2500');
  await page.getByLabel('Name', { exact: true }).fill('Paper OKX Europe');
  await page.getByRole('button', { name: 'Save account' }).click();
  const row = page.locator('.item', { hasText: 'Paper OKX Europe' });
  await row.getByText('closes everything after losing $2,500').waitFor({ timeout: 30_000 });
  await row.getByRole('button', { name: 'Edit' }).click();
  await page.getByText(/Counted from \$5,000\.00/).waitFor({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Count again from now' }).scrollIntoViewIfNeeded();
  await shot('22-total-loss');
  await page.getByRole('button', { name: 'Count again from now' }).click();
  await page.getByText(/Counted from \$5,000\.00/).waitFor();
  await page.keyboard.press('Escape');
  const found = await page.evaluate(() => window.harness.call('marketSearch', { exchange: 'myokx', query: 'BTC/USD:USD' })) as { symbol: string }[];
  const symbol = found[0].symbol;
  const [o] = await page.evaluate((symbol) => window.harness.call('order', { intent: { account: 'Paper OKX Europe', symbol, side: 'buy', type: 'market', amount: 10, leverage: 5 } }), symbol) as any[];
  assert.equal(o.status, 'filled', o.error);
  const over = await page.evaluate((symbol) => window.harness.call('order', { intent: { account: 'Paper OKX Europe', symbol, side: 'buy', type: 'market', amount: 10, leverage: 20 } }).then(() => 'taken', (e: Error) => e.message), symbol);
  assert.match(String(over), /up to 10x/);
  await page.evaluate((symbol) => window.harness.call('order', { intent: { account: 'Paper OKX Europe', symbol, side: 'sell', type: 'market', amount: 10, reduceOnly: true } }), symbol);
  return `${symbol}, $${o.valueUsd.toFixed(2)}`;
});
await step('the ChatGPT plan is offered, and the sign-in can be cancelled', async () => {
  // Only up to the browser. The address is caught here, so nothing opens and OpenAI hears nothing.
  await app.evaluate(({ shell }) => { (globalThis as any).opened = []; shell.openExternal = async (url: string) => void (globalThis as any).opened.push(url); });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Add another AI' }).click();
  await page.getByRole('button', { name: /ChatGPT subscription/ }).click();
  await shot('17-chatgpt');
  await page.getByRole('button', { name: 'Continue with ChatGPT' }).click();
  await page.getByText('Waiting for you to finish in the browser').waitFor();
  const [url] = await app.evaluate(() => (globalThis as any).opened as string[]);
  assert.match(url, /^https:\/\/auth\.openai\.com\/api\/accounts\/authorize\?client_id=dynamic_agent_client&agent_name_hint=CCXT\+Harness&/);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByText('The sign-in was cancelled.').waitFor();
  await page.getByRole('button', { name: 'Close', exact: true }).last().click();
});
await step('memory and check-ins: written, confirmed and kept', async () => {
  const memory = () => page.evaluate(() => window.harness.call('snapshot').then((s) => [s.memory, s.settings.heartbeat, s.settings.guard]));
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Memory and check-ins' }).click();
  await page.getByLabel('About you').fill('- Trades BTC and ETH, never memecoins\n- Wants short answers');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).waitFor({ state: 'detached' });
  // The AI wrote this in a chat that had read the news.
  fs.appendFileSync(path.join(data, 'desk/memory/lessons.md'), '- 2026-12-30: OKX to KuCoin gaps under 20 bps did not cover the fees\n- (not confirmed) 2026-12-30: ETF headlines moved BTC 1.4% within ten minutes\n');
  await page.getByLabel('How often').selectOption('Every 8 hours');
  await page.getByLabel('A big price move, in percent').fill('5');
  await page.getByLabel('A big price move, in percent').blur();
  await page.getByRole('heading', { name: 'Open orders and positions' }).scrollIntoViewIfNeeded();
  await shot('18-open-trades');
  await page.getByLabel('About you').fill('- Trades BTC and ETH, never memecoins\n- Wants short answers.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Keep' }).waitFor();
  await shot('17-memory');
  await page.getByRole('button', { name: 'Keep' }).click();
  await page.getByRole('button', { name: 'Keep' }).waitFor({ state: 'detached' });
  const [m, h, g] = await memory();
  assert.equal(m.you, '- Trades BTC and ETH, never memecoins\n- Wants short answers.');
  assert.equal(m.lessons.split('\n').length, 2);
  assert.deepEqual(g, { on: true, pct: 5 });
  assert.deepEqual(h, { minutes: 480, from: '08:00', to: '22:00' });
  await page.keyboard.press('Escape');
});
await step('hooks: what is always on, the ones the AI wrote, switch off and delete', async () => {
  const hooks = () => page.evaluate(() => window.harness.call('snapshot').then((s) => s.hooks));
  await page.locator('.composer textarea').first().fill('hooks please');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.harness.call('snapshot').then((s: any) => s.hooks.length === 2), undefined, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Hooks', exact: true }).click();
  await page.getByText('Order limits').waitFor();
  await shot('19-hooks');
  await page.getByRole('checkbox', { name: /Nothing new after 22:00/ }).click();
  await page.waitForFunction(() => window.harness.call('snapshot').then((s: any) => s.hooks.some((h: any) => !h.on)));
  await page.locator('.hook', { hasText: 'Log every fill' }).getByText('Code and log').click();
  await page.locator('.hook', { hasText: 'Log every fill' }).getByRole('button', { name: 'Delete this hook' }).click();
  await page.locator('.hook', { hasText: 'Log every fill' }).waitFor({ state: 'detached' });
  assert.deepEqual((await hooks()).map((h: any) => [h.name, h.on]), [['Nothing new after 22:00', false]]);
  await page.keyboard.press('Escape');
});
await step('the journal: fills of this session, after fees, by who traded', async () => {
  await page.getByRole('button', { name: 'Journal' }).click();
  const sheet = page.locator('dialog .journal');
  await sheet.getByText('locked in, after fees and funding').waitFor();
  await sheet.getByRole('button', { name: 'Traded by' }).click();
  await sheet.getByRole('cell', { name: 'OKX and KuCoin spread', exact: true }).waitFor();
  assert.match(await sheet.getByText('Fees', { exact: true }).first().locator('xpath=..').innerText(), /−\$[1-9]/);
  await shot('20-journal');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
});
await step('stress test: one press in the strategy window', async () => {
  await page.locator('.composer textarea').first().fill('trend please');
  await page.keyboard.press('Enter');
  const window_ = page.locator('.widget', { hasText: 'ETH trend' });
  const press = window_.getByRole('button', { name: 'Stress test' });
  await press.waitFor({ timeout: 60_000 });
  await press.click();
  await window_.locator('.verdict').waitFor({ timeout: 90_000 });
  await window_.getByRole('button', { name: 'Fill the workspace' }).click();
  await page.locator('.verdict').scrollIntoViewIfNeeded();
  await shot('21-stress');
  const said = (await page.locator('.verdict').innerText()) + ' ' + (await page.locator('.checks').innerText()).replace(/\n/g, ' ');
  await page.getByRole('button', { name: 'Back to all widgets' }).click();
  return said;
});
await step('About: logo, version, support and the chart license', async () => {
  await page.getByRole('button', { name: 'About CCXT Harness' }).click();
  await page.getByText(/^Version \d+\.\d+\.\d+$/).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Open an issue' }).getAttribute('href'), 'https://github.com/ccxt/ccxt/issues/new/choose');
  assert.equal(await page.getByRole('link', { name: 'https://www.tradingview.com/' }).count(), 1);
  await shot('16-about');
  await page.getByRole('button', { name: 'Close', exact: true }).last().click();
  assert.equal(await page.locator('#tv-attr-logo').count(), 0, 'no TradingView logo on the charts');
});
await step('recording a market from Settings', async () => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Recordings' }).click();
  await page.getByLabel('Exchange', { exact: true }).fill('okx');
  await page.getByLabel('Market', { exact: true }).fill('BTC/USDT');
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await page.getByText('recording', { exact: true }).waitFor({ timeout: 30_000 });
  await page.waitForTimeout(12_000);
  await shot('10-recordings');
  await page.getByRole('button', { name: 'Stop', exact: true }).last().click();
  await page.getByText(/OKX, stopped/).waitFor();
  await page.keyboard.press('Escape');
});
await step('a proxy: wrong password refused, live prices through it, in use cannot be removed', async () => {
  const proxy = await proxyServer('trader:proxy-password-9');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Proxies' }).click();
  await page.getByRole('button', { name: 'Add a proxy' }).click();
  await page.getByLabel('Address').fill(`http://trader:wrong@127.0.0.1:${proxy.port}`);
  await page.getByRole('button', { name: 'Save proxy' }).click();
  await page.getByText('does not accept this user name or password').waitFor();
  await page.getByLabel('Address').fill(`http://trader:proxy-password-9@127.0.0.1:${proxy.port}`);
  await page.getByLabel('Name', { exact: true }).fill('Test proxy');
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await page.getByText('Used for exchanges').waitFor();
  await page.getByRole('button', { name: 'Test', exact: true }).click();
  await page.getByText(/OKX: connected in [\d.]+ s, live prices work/).waitFor({ timeout: 40_000 });
  await shot('18-proxies');
  assert.ok(proxy.seen.some((h) => h.startsWith('ws')) && proxy.seen.some((h) => h.startsWith('www.okx.com')), proxy.seen.join());
  await page.getByRole('button', { name: 'Remove' }).click();
  await page.getByText(/Still used for exchanges/).waitFor();
  await proxy.close();
  await page.getByRole('button', { name: 'Test', exact: true }).click();
  await page.getByText('The proxy could not be reached').waitFor();
  await page.getByLabel('Exchanges').selectOption({ label: 'No proxy' });
  await page.getByText('Not used yet').waitFor();
  await page.getByRole('button', { name: 'Remove' }).click();
  await page.locator('.item', { hasText: 'Test proxy' }).waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');
  return [...new Set(proxy.seen)].join(', ');
});
await step('light theme', async () => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Look and layout' }).click();
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.locator('.workspace').evaluate((e) => e.scrollTo(0, 0));
  await page.waitForTimeout(1500);
  await shot('9-desk-light');
});
const custom = (f: string) => path.join(fs.existsSync(path.join(data, 'custom')) ? data : path.join(data, 'desk'), 'custom', f);
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
await step('a limit refuses an order: the AI opens the limits, and only the user changes them', async () => {
  const limit = (usd: number) => page.evaluate(async (usd) => { const { settings } = await window.harness.call('snapshot'); const a = settings.accounts.find((x: any) => x.name === 'Paper OKX'); await window.harness.call('saveAccount', { account: { ...a, limits: { ...a.limits, maxOrderUsd: usd } } }); }, usd);
  await limit(50);
  await page.getByRole('textbox', { name: 'Message' }).fill('put in okx a buy order of 100 USD');
  await page.keyboard.press('Enter');
  const box = page.getByRole('dialog', { name: 'Limits of Paper OKX' });
  await box.waitFor({ timeout: 20_000 });
  await box.getByText('You asked for a $100 order').waitFor();
  assert.equal(await box.getByLabel('Largest order, $').inputValue(), '50');
  await shot('19-limits');
  await box.getByLabel('Largest order, $').fill('150');
  await box.getByRole('button', { name: 'Save limits' }).click();
  // It must go by itself, before the next message is typed. Saving alone can take half a second on a slow computer.
  await box.waitFor({ state: 'detached', timeout: 2000 });
  await page.getByText('The $100 order is in.').waitFor({ timeout: 20_000 });
  const snap = await page.evaluate(() => window.harness.call('snapshot'));
  assert.equal(snap.settings.accounts.find((a: any) => a.name === 'Paper OKX').limits.maxOrderUsd, 150);
  assert.equal(snap.orders.filter((o: any) => o.price === 10_000 && o.status === 'open').length, 1, JSON.stringify([snap.desks[0].chat.slice(-5).map((c: any) => c.tool?.detail ?? c.text), snap.orders.filter((o: any) => o.origin === 'ai' || o.source === 'AI').slice(-3)]).slice(0, 1800));
  await limit(5000);
});
await step('the AI rearranges the app, a file from outside does too, and shortcuts work', async () => {
  await page.getByRole('textbox', { name: 'Message' }).fill('put a watchlist on the right');
  await page.keyboard.press('Enter');
  await page.getByText('Your watchlist is on the right now.').waitFor({ timeout: 20_000 });
  await page.locator('.side-widget').first().waitFor();
  const x = async (sel: string) => (await page.locator(sel).first().boundingBox())!.x;
  assert.ok((await x('.rail')) > (await x('.workspace')) && (await x('.chat')) < (await x('.workspace')));
  for (const name of ['Settings', 'Halt trading']) assert.ok(await page.locator('.top').getByRole('button', { name }).isVisible(), name);
  await page.locator('.side-widget td.num').first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await shot('20-layout-mine');
  await page.keyboard.press(`${mod}+b`);
  await page.locator('.rail').waitFor({ state: 'detached' });
  await page.locator('.top .desk').first().waitFor();
  await page.keyboard.press(`${mod}+b`);
  await page.keyboard.press(`${mod}+j`);
  await page.locator('.chat').waitFor({ state: 'detached' });
  await page.keyboard.press(`${mod}+l`);
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Message');
  for (const [theme, layout] of [['blocks', 'trader'], ['phosphor', 'focus'], ['newsprint', 'main'], ['candy', 'trader']]) {
    fs.writeFileSync(custom('settings.json'), JSON.stringify({ theme, layout }));
    await page.waitForFunction(([t, l]) => window.harness.call('snapshot').then((s) => s.custom.theme === t && s.custom.layout === l), [theme, layout]);
    await page.waitForTimeout(2500);
    assert.ok(await page.locator('.messages').evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 60), `the newest message is in sight in ${layout}`);
    for (const t of await page.locator('.rail .body').all()) assert.ok(await t.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `the sidebar of ${layout} is cut off on the right`);
    await shot(`21-${theme}-${layout}`);
  }
  fs.writeFileSync(custom('layouts/broken.json'), '{ "name": "Broken", "sidebar": { "side": "top" } }');
  await page.getByText('A file that changes the app was not used').first().waitFor({ timeout: 8000 });
});
await step('Look and layout: change a shortcut, share a workspace, take one over', async () => {
  await page.keyboard.press(`${mod}+,`);
  await page.getByRole('button', { name: 'Look and layout' }).click();
  await page.locator('.missing', { hasText: 'layouts/broken.json' }).waitFor();
  await shot('22-look-page');
  fs.rmSync(custom('layouts/broken.json'));
  await page.locator('.missing', { hasText: 'layouts/broken.json' }).waitFor({ state: 'detached', timeout: 8000 });
  await page.getByLabel('Shortcut for Open the journal').click();
  await page.keyboard.press(`${mod}+Shift+u`);
  await page.waitForFunction(() => window.harness.call('snapshot').then((s) => s.custom.keys.journal === 'mod+shift+u'));
  await page.getByRole('button', { name: 'Make the file' }).click();
  await page.getByText(/^Saved as/).waitFor();
  const [file] = fs.readdirSync(custom('shared'));
  await page.getByText(/^Saved as/).scrollIntoViewIfNeeded();
  await shot('23-share');
  await page.getByLabel('Shared file').setInputFiles(custom(`shared/${file}`));
  await page.getByText(/code that someone else wrote/).waitFor();
  await page.getByRole('button', { name: 'Add what is ticked' }).scrollIntoViewIfNeeded();
  await shot('24-take-over');
  const { desks } = await page.evaluate(() => window.harness.call('snapshot'));
  await page.getByRole('button', { name: 'Add what is ticked' }).click();
  await page.getByText('Added. The new workspace is in your list.').waitFor();
  const after = await page.evaluate(() => window.harness.call('snapshot'));
  assert.equal(after.desks.length, desks.length + 1);
  await page.evaluate((id) => window.harness.call('removeDesk', { deskId: id }), after.desks.at(-1).id);
  await page.evaluate(() => window.harness.call('chooseCustom', { theme: 'dark', layout: 'main' }));
  await page.keyboard.press('Escape');
});
await step('the AI looks at the screen it built, and never at a dialog', async () => {
  fs.writeFileSync(custom('settings.json'), JSON.stringify({ theme: 'dark', layout: 'main' }));
  await page.keyboard.press(`${mod}+n`);
  await page.getByText('What should this workspace do?').waitFor();
  await page.getByRole('textbox', { name: 'Message' }).fill('check your work');
  await page.keyboard.press('Enter');
  await page.getByText('I checked the screen.').waitFor({ timeout: 40_000 });
  const { messages } = mock.requests.at(-1);
  const seen = JSON.parse(messages.findLast((m: any) => m.role === 'tool').content);
  const [chart, tall, nothing, orders] = seen.windows;
  assert.equal(chart.problems, undefined, JSON.stringify(chart));
  assert.match(tall.problems.join(), /cut off and need scrolling/);
  assert.match(nothing.problems.join(), /panel is blank/);
  assert.equal(orders.onScreen, 'part');
  const picture = Buffer.from(messages.at(-1).content[1].image_url.url.split(',')[1], 'base64');
  if (shots) fs.writeFileSync(path.join(shots, '25-what-the-ai-sees.jpg'), picture);
  const real = await page.evaluate(() => { const b = document.querySelector('main.workspace')!.getBoundingClientRect(); return { rows: Math.floor((b.height + 1) / 41) }; });
  assert.equal(seen.rowsOnScreen, real.rows);
  const desk = await page.evaluate(() => window.harness.call('snapshot').then((s) => s.desks.find((d: any) => d.id === (document.querySelector('main.workspace') as HTMLElement).dataset.desk)));
  assert.ok(desk);
  await page.getByRole('button', { name: 'Settings' }).click();
  const again = async (times: number) => {
    await page.evaluate((deskId) => window.harness.call('chat', { deskId, text: 'check your work' }), desk.id);
    for (let i = 0; ; i++) {
      const chat: any[] = await page.evaluate((id) => window.harness.call('snapshot').then((s) => s.desks.find((d: any) => d.id === id).chat), desk.id);
      if (chat.filter((c) => c.text === 'I checked the screen.').length === times) break;
      assert.ok(i < 300, 'no answer');
      await page.waitForTimeout(100);
    }
    return mock.requests.at(-1).messages.findLast((m: any) => m.role === 'tool').content;
  };
  assert.match(await again(2), /None\. The user has a dialog open/);
  await page.keyboard.press('Escape');
  await page.locator('dialog[open]').waitFor({ state: 'detached' });
  await page.keyboard.press(`${mod}+1`);
  assert.match(await again(3), /another workspace on the screen/);
  return `${seen.rowsOnScreen} rows, picture of ${Math.round(picture.length / 1000)} KB`;
});
await step('no errors in the console', async () => assert.deepEqual(problems.filter((p) => !/example\.com|Fetch API cannot load/.test(p)), []));
await app.close();
// Windows locks some files while the app runs, so this comes after.
await step('no secret reaches the disk in the clear', async () => {
  const hits: string[] = [];
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((f) => { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.isFile() && ['test-key-123', 'proxy-password-9'].some((s) => fs.readFileSync(p).includes(s))) hits.push(path.relative(data, p)); });
  walk(data);
  assert.deepEqual(hits, []);
  assert.ok(mock.requests.every((r) => r.auth === 'Bearer test-key-123'));
});
await step('everything is there after a restart, with strategies stopped', async () => {
  ({ app, page, problems } = await launch());
  await page.locator('.widget').first().waitFor({ timeout: 20_000 });
  assert.equal(await page.locator('.widget').count(), 11);
  await page.getByText('only when the gap beats both fees').waitFor();
  assert.equal(await page.getByText('Running', { exact: true }).count(), 0);
  const { persistent } = await page.evaluate(() => window.harness.vault());
  if (process.platform === 'darwin') assert.ok(persistent, 'the Keychain is not in use');
  if (persistent) {
    const before = mock.requests.length;
    await page.locator('textarea').last().fill('Are you there?');
    await page.getByRole('button', { name: 'Send' }).click();
    while (mock.requests.length === before) await page.waitForTimeout(100);
    assert.equal(mock.requests.at(-1).auth, 'Bearer test-key-123');
  }
  await app.close();
  return persistent ? 'saved keys were read back' : 'no keyring here, so keys were not saved';
});
await step('if the user chose it, strategies start again with the app, and the computer stays awake unless the user says no', async () => {
  const awake = () => app.evaluate(({ powerSaveBlocker }) => [0, 1, 2, 3].some((i) => powerSaveBlocker.isStarted(i)));
  ({ app, page, problems } = await launch());
  await page.locator('.widget').first().waitFor({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'General' }).click();
  await page.getByLabel(/Start running strategies again/).click();
  await page.locator('input:checked').nth(1).waitFor();
  await shot('23-general');
  const keep = page.getByLabel(/Keep the computer awake/);
  assert.equal(await keep.isChecked(), true);
  assert.equal(await awake(), true);
  await keep.click();
  await page.waitForTimeout(500);
  assert.equal(await keep.isChecked(), false);
  assert.equal(await awake(), false);
  await page.keyboard.press('Escape');
  await page.evaluate(async () => { const s = await window.harness.call('snapshot') as any; await window.harness.call('strategyStart', { id: s.strategies.find((x: any) => x.name === 'ETH trend').id }); });
  await page.waitForTimeout(500);
  assert.equal(await awake(), false);
  await app.close();
  ({ app, page, problems } = await launch());
  const running = () => page.evaluate(async () => ((await window.harness.call('snapshot')) as any).strategies.filter((x: any) => x.status === 'running').map((x: any) => x.name));
  const from = Date.now();
  while (!(await running()).length && Date.now() - from < 60_000) await page.waitForTimeout(300);
  assert.deepEqual(await running(), ['ETH trend']);
  await page.waitForTimeout(500);
  assert.equal(await awake(), false);
  await page.evaluate(() => window.harness.call('saveRunning', { awake: true }));
  await page.waitForTimeout(500);
  assert.equal(await awake(), true);
  const note = `started again after ${((Date.now() - from) / 1000).toFixed(1)} s`;
  await app.close();
  return note;
});
mock.close();
fs.rmSync(data, { recursive: true, force: true });
console.log(failed.length ? `\n${failed.length} failed: ${failed.join(', ')}` : '\nAll passed');
process.exit(failed.length ? 1 : 0);
