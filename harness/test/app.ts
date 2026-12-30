// Drives the real desktop app with a scripted model, live market data and paper money.
// APP=<path> tests a packaged build instead of the source.
// Run with: npm run test:app (on a Linux server: xvfb-run -a npm run test:app)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';
import { mockModel } from './mock-model';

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
    { text: 'The desk is built and the strategy is running on paper.\n\nI started with a stock of $1,000 of each coin on both exchanges, because selling on one while buying on the other needs coins on both. After that it trades $300 at a time, **only when the gap beats both fees by 2 basis points**. Most of the time it will wait: gaps are usually about the size of the fees.\n\nI also set an alert for a 3% BTC drop within an hour.' },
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
    console.log(`FAIL  ${name}: ${e.message.slice(0, 900)}`);
    await shot(`fail-${failed.length}`).catch(() => {});
  }
};

await step('opens on one text box', async () => {
  await page.getByRole('heading', { name: 'What should this desk do?' }).waitFor({ timeout: 20_000 });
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
await step('the AI builds the desk and starts the strategy', async () => {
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
  await page.waitForTimeout(1500);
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
await step('light theme', async () => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'General' }).click();
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.locator('.workspace').evaluate((e) => e.scrollTo(0, 0));
  await page.waitForTimeout(1500);
  await shot('9-desk-light');
});
await step('no secret reaches the disk in the clear', async () => {
  const hits: string[] = [];
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((f) => { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (f.isFile() && fs.readFileSync(p).includes('test-key-123')) hits.push(path.relative(data, p)); });
  walk(data);
  assert.deepEqual(hits, []);
  assert.ok(mock.requests.every((r) => r.auth === 'Bearer test-key-123'));
});
await step('no errors in the console', async () => assert.deepEqual(problems.filter((p) => !/example\.com|Fetch API cannot load/.test(p)), []));
await app.close();
await step('everything is there after a restart, with strategies stopped', async () => {
  ({ app, page, problems } = await launch());
  await page.locator('.widget').first().waitFor({ timeout: 20_000 });
  assert.equal(await page.locator('.widget').count(), 10);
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
mock.close();
fs.rmSync(data, { recursive: true, force: true });
console.log(failed.length ? `\n${failed.length} failed: ${failed.join(', ')}` : '\nAll passed');
process.exit(failed.length ? 1 : 0);
