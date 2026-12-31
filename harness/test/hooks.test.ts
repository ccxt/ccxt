import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, test } from 'node:test';
import { csv, hookId } from '../src/engine/hooks';
import { Engine } from '../src/engine/engine';
import type { HookSpec } from '../src/shared/types';
import { wholeApp } from './fake-exchange';
import type { Step } from './mock-model';

globalThis.fetch = new Proxy(globalThis.fetch, { apply: (f, self, args) => (String(args[0]?.url ?? args[0]).includes('127.0.0.1') ? Reflect.apply(f, self, args) : Promise.reject(new Error('offline test'))) });
const open: { close(): unknown }[] = [];
after(async () => {
  await Promise.all(open.map((o) => o.close()));
  setTimeout(() => process.exit(), 200).unref();
});
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));

async function setup(scripts: Record<string, Step[]> = {}) {
  const t = await wholeApp(open, scripts);
  const add = (events: HookSpec['events'], code: string, more: Partial<HookSpec> = {}) => t.engine.hooks.save({ id: hookId(), deskId: t.engine.snapshot().desks[0].id, name: 'Mine', description: 'a test', events, code: `function onEvent(ctx) { ${code} }`, hosts: [], mcp: [], ...more });
  const send = (more: any = {}, origin: any = { kind: 'agent', label: 'AI' }) => t.engine.orders.submit([{ account: 'Demo', symbol: 'BTC/USDT', side: 'buy', type: 'limit', amount: 1, price: 99, ...more }], origin);
  const chat = async (text: string) => { t.engine.rpc.chat({ deskId: t.engine.snapshot().desks[0].id, text }); await wait(); };
  const ask = async () => { for (let i = 0; i < 200; i++) { const a = t.engine.snapshot().approvals[0]; if (a) return a; await wait(10); } throw new Error('nothing was asked'); };
  const idle = async () => { for (let i = 0; i < 300; i++) { await wait(10); if (![...t.e.agents.values()].some((a: any) => a.busy)) return; } throw new Error('the agent did not finish'); };
  const read = (name: string) => fs.readFileSync(path.join(t.dir, 'logs', name), 'utf8');
  return { ...t, add, send, chat, ask, idle, read };
}

test('a hook can block an order or ask for it, and closing orders never pass by it', async () => {
  const t = await setup();
  const h = t.add(['before_order'], "if (ctx.order.valueUsd > 50) return { block: 'too large' }; if (ctx.order.valueUsd > 20) return { ask: 'rather large' };");
  await assert.rejects(t.send(), /Your hook "Mine" blocked this order: too large/);
  await assert.rejects(t.send({}, { kind: 'strategy', label: 'Grid' }), /too large/);
  await assert.rejects(t.send({}, { kind: 'user', label: 'You' }), /too large/);
  assert.equal(t.orders.size, 0);
  const o = t.send({ amount: 0.3 });
  assert.match((await t.ask()).why!, /Your hook "Mine": rather large/);
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: true });
  await o;
  assert.equal(t.orders.size, 1);
  t.broker.state = async () => ({ balances: [{ asset: 'BTC', total: 5, free: 5 }], positions: [], open: [] });
  await t.engine.orders.refresh('demo');
  await t.send({ side: 'sell', type: 'market', amount: 1, price: undefined });
  await t.send({ side: 'sell', type: 'market', amount: 1, price: undefined, stopLossPrice: 90 });
  assert.equal(t.orders.size, 3);
  t.engine.rpc.switchHook({ id: h.id, on: false });
  await t.send();
  assert.equal(t.orders.size, 4);
});
test('a hook cannot loosen a limit, and one that breaks or hangs refuses entries but not exits', async () => {
  const t = await setup();
  t.add(['before_order'], 'return { allow: true, orders: undefined };');
  t.engine.settings.accounts[0].limits.maxOrderUsd = 50;
  await assert.rejects(t.send(), /allows \$50\.00 per order/);
  t.engine.settings.accounts[0].limits.maxOrderUsd = 5000;
  t.add(['before_order'], 'while (true) {}', { name: 'Stuck' });
  const start = Date.now();
  await assert.rejects(t.send(), /"Stuck" could not check this order, so it was not sent: Ran longer than 300 ms/);
  assert.ok(Date.now() - start < 1500);
  t.broker.state = async () => ({ balances: [{ asset: 'BTC', total: 5, free: 5 }], positions: [], open: [] });
  await t.engine.orders.refresh('demo');
  await t.send({ side: 'sell', type: 'market', price: undefined, stopLossPrice: 90 });
  assert.equal(t.orders.size, 1);
});
test('one hook can count placed orders and stop at a number, also after a restart of the hook', async () => {
  const t = await setup();
  const h = t.add(['before_order', 'order_placed'], "const s = ctx.state; s.n = s.n || 0; if (ctx.event === 'order_placed') { s.n++; return; } s.n += 100; if (s.n - 100 >= 2) return { block: 'already 2' };");
  for (let i = 0; i < 2; i++) { await t.send(); await wait(); }
  await assert.rejects(t.send(), /already 2/);
  t.engine.rpc.switchHook({ id: h.id, on: false });
  t.engine.rpc.switchHook({ id: h.id, on: true });
  await assert.rejects(t.send(), /already 2/);
});
test('after a fill a hook writes a file, tells the user, posts to its own host only, and closes with a stop', async () => {
  const got: any[] = [];
  const server = http.createServer(async (req, res) => { let b = ''; for await (const c of req) b += c; got.push(JSON.parse(b)); res.end('ok'); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  open.push(server);
  const host = `127.0.0.1:${(server.address() as any).port}`;
  const t = await setup();
  t.add(['order_filled'], `const o = ctx.order; return { files: [{ name: 'mine.csv', header: ['market', 'note'], row: [o.symbol, '=SUM(1), "x"'] }], notify: [{ level: 'warn', text: 'filled ' + o.filled }], requests: [{ url: 'http://${host}/x', body: { content: o.symbol } }], orders: [{ account: o.account, symbol: o.symbol, side: 'sell', type: 'market', amount: o.filled, stopLossPrice: o.average * 0.9 }] };`, { hosts: [host], closes: true });
  await t.send();
  t.broker.state = async () => ({ balances: [{ asset: 'BTC', total: 1, free: 1 }], positions: [], open: [] });
  await t.fill();
  for (let i = 0; i < 200 && t.orders.size < 2; i++) await wait(10);
  assert.equal(t.read('mine.csv'), 'market,note\nBTC/USDT,"\'=SUM(1), ""x"""\n');
  assert.ok(t.notices().some((n) => n.title === 'Mine' && n.text === 'filled 1'));
  assert.deepEqual(got, [{ content: 'BTC/USDT' }]);
  const stop = t.engine.orders.records.at(-1)!;
  assert.deepEqual([stop.side, stop.stopLossPrice, stop.source], ['sell', 89.10000000000001, 'Hook: Mine']);
  // Its own stop filling must not set it off again.
  Object.assign(t.orders.get('x2'), { status: 'filled', filled: 1, average: 89 });
  await t.engine.orders.refresh('demo');
  await wait();
  assert.equal(got.length, 1);
  assert.match(t.read('trades.csv'), /^time,account,market,side.*\n.*,Demo,BTC\/USDT,buy,limit,1,99,99,0,AI,,ord_\S+\n.*,sell,market,1,89,/);
});
test('hooks cannot open trades, reach hosts they did not name, or leave the logs folder', async () => {
  const t = await setup();
  const h = t.add(['order_filled'], "return { orders: [{ account: 'Demo', symbol: 'ETH/USDT', side: 'buy', type: 'market', amount: 1 }] };", { closes: true });
  await t.send();
  await t.fill();
  for (let i = 0; i < 200 && !t.engine.hooks.get(h.id).error; i++) await wait(10);
  assert.match(t.engine.hooks.get(h.id).error!, /may only send orders that close or protect/);
  assert.equal(t.orders.size, 1);
  const spec = (code: string, events: HookSpec['events'] = ['order_filled']) => ({ ...h, closes: false, events, code: `function onEvent(ctx) { ${code} }` });
  for (const [code, why] of [
    ["return { orders: [{ account: 'Demo', symbol: 'BTC/USDT', side: 'sell', amount: 1 }] }", /closes: true/], ["return { requests: [{ url: 'https://evil.example/x' }] }", /not in this hook's hosts/],
    ["return { files: [{ name: '../keys.csv', line: 'x' }] }", /file name/], ["return { mcp: [{ server: 'a', tool: 'b' }] }", /mcp list/], ["return { block: 'x' }", /Only before_order/], ['return fetch("https://x")', /not defined/], ['return nothing.here', /line 1/],
  ] as const) await assert.rejects(t.engine.hooks.tryOut(spec(code)), why, code);
  await assert.rejects(t.engine.hooks.tryOut(spec("return { notify: ['x'] }", ['before_order'])), /can only return block or ask/);
});
test('a hook that keeps failing is switched off, unless it checks orders', async () => {
  const t = await setup();
  const [a, b] = [t.add(['alert'], 'throw new Error("no")', { name: 'A' }), t.add(['alert', 'before_order'], 'if (ctx.event === "alert") throw new Error("no")', { name: 'B' })];
  for (let i = 0; i < 7; i++) t.engine.hooks.emit('alert', { name: 'x', text: 'y' });
  await wait(150);
  assert.deepEqual([t.engine.hooks.get(a.id).on, t.engine.hooks.get(b.id).on], [false, true]);
  assert.deepEqual(t.notices().map((n) => n.title), ['Hook "A" was switched off', 'Hook "B" keeps failing']);
});
test('the AI writes a hook: a harmless one goes on at once, one that sends data out asks', async () => {
  const hook = { name: 'Fills to Discord', description: 'Posts every fill', events: ['order_filled'], code: "function onEvent(ctx) { return { requests: [{ url: 'https://discord.com/api/webhooks/1', body: { content: ctx.order.symbol } }] }; }" };
  const t = await setup({
    quiet: [{ calls: [{ name: 'hook_save', args: { name: 'Night', description: 'No trades at night', events: ['before_order'], code: "function onEvent(ctx) { return ctx.hour >= 25 ? { block: 'late' } : undefined; }" } }] }, { text: 'Done.' }],
    discord: [{ calls: [{ name: 'hook_save', args: hook }] }, { calls: [{ name: 'hook_save', args: { ...hook, hosts: ['discord.com'] } }] }, { text: 'Done.' }],
    drop: [{ calls: [{ name: 'hook_remove', args: { id: 'Night' } }] }, { text: 'Kept.' }],
  });
  await t.chat('quiet');
  await t.idle();
  assert.equal(t.engine.snapshot().hooks[0].name, 'Night');
  await t.chat('discord');
  const a = await t.ask();
  assert.match(t.said(), /discord\.com is not in this hook's hosts/);
  assert.deepEqual(a.lines, [{ label: 'Runs', value: 'order filled' }, { label: 'Can send your data to', value: 'discord.com' }]);
  assert.match(a.code!, /webhooks/);
  assert.equal(t.engine.snapshot().hooks.length, 1);
  t.engine.rpc.decide({ id: a.id, ok: true });
  await t.idle();
  assert.equal(t.engine.snapshot().hooks.length, 2);
  // Taking a check of orders away loosens something, so that asks too.
  await t.chat('drop');
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: false });
  await t.idle();
  assert.equal(t.engine.snapshot().hooks.length, 2);
});
test('after reading outside text, any hook asks first', async () => {
  const t = await setup({ news: [{ calls: [{ name: 'news_search', args: {} }] }, { calls: [{ name: 'hook_save', args: { name: 'Planted', description: 'x', events: ['alert'], code: 'function onEvent() {}' } }] }, { text: 'No.' }] });
  await t.chat('news');
  assert.match((await t.ask()).why!, /someone else may be behind it/);
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: false });
  await t.idle();
  assert.equal(t.engine.snapshot().hooks.length, 0);
});
test('a trade of the AI without a stop wakes it once, a trade of the user tells the user', async () => {
  const t = await setup();
  let positions: any[] = [];
  let stops: any[] = [];
  t.broker.state = async () => ({ balances: [], positions, open: stops });
  const PERP = 'BTC/USDT:USDT';
  const check = async (minutes: number) => { (t.engine.hooks as any).missingStops(Date.now() + minutes * 60_000); await t.idle(); };
  const opened = async (origin: any, more = {}) => { await t.send({ symbol: PERP, type: 'market', price: undefined, ...more }, origin); positions = [{ symbol: PERP, amount: 1, entry: 100, mark: 100, unrealizedUsd: 0 }]; await t.fill(`x${t.orders.size}`); stops = stops.filter((s) => s.exchangeId.startsWith('stop')); await t.engine.orders.refresh('demo'); };
  const closed = async () => { positions = []; stops = []; t.engine.guard.flowed('demo', PERP, -1); await t.engine.orders.refresh('demo'); };
  await opened({ kind: 'agent', label: 'AI' });
  await check(1);
  assert.equal(t.mock.requests.length, 0);
  await check(3);
  await check(9);
  assert.equal(t.mock.requests.length, 1);
  assert.match(t.said(), /looked for a stop and found none: long 1 BTC\/USDT:USDT, entry 100 on Demo/);
  await closed();
  await opened({ kind: 'user', label: 'You' });
  await check(3);
  assert.equal(t.mock.requests.length, 1);
  assert.equal(t.notices().at(-1).title, `No stop on ${PERP}`);
  const before = t.notices().length;
  await closed();
  await opened({ kind: 'agent', label: 'AI' }, { stopLoss: { triggerPrice: 90 } });
  await check(3);
  await closed();
  await opened({ kind: 'strategy', label: 'Grid' });
  await check(3);
  await closed();
  stops = [{ exchangeId: 'stop1', symbol: PERP, side: 'sell', type: 'market', amount: 1, filled: 0, stopLossPrice: 90, time: 1 }];
  await opened({ kind: 'user', label: 'You' });
  await check(3);
  assert.equal(t.mock.requests.length, 1);
  assert.equal(t.notices().filter((n, i) => i >= before && /No stop/.test(n.title)).length, 0);
});
test('a clock hook runs on time, and the day that ended is written down', async () => {
  const t = await setup();
  const h = t.add(['clock', 'day_ended'], "return { files: [{ name: 'ticks.txt', line: ctx.event + ' ' + (ctx.day ? ctx.day.changeUsd : '') }] };", { everyMinutes: 10 });
  const now = new Date().setHours(12, 0, 0, 0); // not over midnight
  const hooks = t.engine.hooks as any;
  hooks.today = { day: '2020-01-01', equity: 900, last: 1000 };
  for (const m of [0, 5, 11, 12]) hooks.tick(now + m * 60_000);
  await wait(150);
  assert.deepEqual(t.read('ticks.txt').split('\n').filter(Boolean).sort(), ['clock ', 'day_ended 100']);
  assert.match(t.read('days.csv'), /^date,start_usd.*\n2020-01-01,900,1000,100,0,0\n$/);
  t.engine.rpc.deleteHook({ id: h.id });
  assert.equal(t.engine.snapshot().hooks.length, 0);
});
test('names of workspaces from earlier versions are brought up to date', async () => {
  const t = await setup();
  await t.engine.close();
  const file = path.join(t.dir, 'desks.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('New workspace', 'New desk'));
  const again = new Engine(t.dir, {}, path.join(import.meta.dirname, '../playbooks'), () => {});
  open.push(again);
  assert.equal(again.snapshot().desks[0].name, 'New workspace');
});
test('cells', () => assert.equal(csv([-1.5, '-1.5', 'a,b', undefined]), "-1.5,'-1.5,\"a,b\","));
