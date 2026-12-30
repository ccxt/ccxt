import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { Placed } from '../src/engine/brokers';
import { Engine, PAPER_LIMITS } from '../src/engine/engine';
import { Guard, isBig, lossShare, type GuardEvent } from '../src/engine/guard';
import { isDue } from '../src/engine/heartbeat';
import { Store } from '../src/engine/store';
import type { OrderRecord } from '../src/shared/types';
import { mockModel, type Step } from './mock-model';

globalThis.fetch = new Proxy(globalThis.fetch, { apply: (f, self, args) => (String(args[0]?.url ?? args[0]).includes('127.0.0.1') ? Reflect.apply(f, self, args) : Promise.reject(new Error('offline test'))) });
const open: { close(): unknown }[] = [];
after(async () => {
  await Promise.all(open.map((o) => o.close()));
  setTimeout(() => process.exit(), 200).unref();
});
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const PERP = 'BTC/USDT:USDT';

function alone(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'))) {
  const events: GuardEvent[] = [];
  const records: OrderRecord[] = [];
  const settings = { on: true, pct: 3 };
  const fate = new Map<string, Placed>();
  const prices = new Map<string, (t: any) => void>();
  const guard = new Guard(new Store(dir), {
    settings: () => settings, records: () => records, happened: (e) => events.push(e),
    listen: (_, symbol, cb) => { prices.set(symbol, cb); return () => prices.delete(symbol); },
    status: async (_, o) => { const f = fate.get(o.exchangeId); if (!f) throw new Error('no answer'); return f; },
  });
  let now = 1_000_000;
  const see = async (state: any = {}, seconds = 5) => {
    now += seconds * 1000;
    guard.seen({ id: 'a', exchange: 'okx', balances: [], ...state.view } as any, { balances: [], positions: [], open: [], ...state }, now);
    await tick();
  };
  const long = (amount: number, more = {}) => ({ positions: [{ symbol: PERP, amount, entry: 100, mark: 100, unrealizedUsd: 0, leverage: 1, ...more }] });
  return { guard, events, records, settings, fate, prices, see, long, dir, price: (p: number, s = PERP) => prices.get(s)?.({ last: p }), texts: () => events.map((e) => e.text).join('\n') };
}

test('a big move is told once, counted from the last alert, and nothing is told once all is closed', async () => {
  const t = alone();
  await t.see(t.long(1));
  for (const p of [100, 102, 98, 97.1]) t.price(p);
  assert.equal(t.events.length, 0);
  t.price(96.9);
  t.price(96.5);
  assert.match(t.texts(), /moved -3\.10%, from 100 to 96\.9, while you have a position there \(long 1, entry 100\)/);
  assert.equal(t.events.length, 1);
  t.price(99.9);
  assert.equal(t.events.length, 2);
  t.guard.flowed('a', PERP, -1);
  await t.see({});
  await t.see({}, 61);
  assert.equal(t.prices.size, 0);
  assert.equal(t.guard.anythingOpen, false);
  assert.equal(t.events.length, 2);
});
test('a position closed or changed from elsewhere is noticed, our own fills are not', async () => {
  const t = alone();
  await t.see(t.long(1));
  t.guard.flowed('a', PERP, 1);
  await t.see(t.long(1)); // the exchange is a moment behind
  await t.see(t.long(2));
  await t.see(t.long(2), 60);
  assert.equal(t.events.length, 0);
  await t.see(t.long(0.5));
  await t.see(t.long(0.5), 13);
  assert.match(t.texts(), /is now long 0\.5\. By this app's own orders it should be long 2/);
  await t.see({ positionsFailed: true });
  await t.see({ positionsFailed: true }, 300);
  assert.equal(t.events.length, 1, 'no answer is not a closed position');
  await t.see({});
  await t.see({}, 13);
  assert.match(t.texts(), /position is closed, and no order sent by this app did it/);
  assert.ok(t.events[1].urgent);
});
test('a fill that the first reading already held raises no alarm, nor does a position first read late', async () => {
  const t = alone();
  await t.see(t.long(1));
  t.guard.flowed('a', PERP, 1);
  for (let i = 0; i < 5; i++) await t.see(t.long(1));
  await t.see(t.long(1), 60);
  const u = alone();
  await u.see({ positionsFailed: true, open: [{ exchangeId: 'x', symbol: PERP, side: 'buy', type: 'limit', amount: 1, filled: 0, price: 90, time: 1 }] });
  await u.see({ ...u.long(3), open: [{ exchangeId: 'x', symbol: PERP, side: 'buy', type: 'limit', amount: 1, filled: 0, price: 90, time: 1 }] });
  await u.see({ ...u.long(3), open: [{ exchangeId: 'x', symbol: PERP, side: 'buy', type: 'limit', amount: 1, filled: 0, price: 90, time: 1 }] }, 60);
  assert.deepEqual([t.events, u.events], [[], []]);
});
test('a stop attached to an entry is followed to its end', async () => {
  const t = alone();
  const stop = { exchangeId: 's1', symbol: PERP, side: 'sell', type: 'market', amount: 1, filled: 0, stopLossPrice: 95, protective: true, time: 1 };
  await t.see({ ...t.long(1), open: [stop] });
  t.fate.set('s1', { exchangeId: 's1', status: 'open', filled: 0, feeUsd: 0 });
  await t.see(t.long(1)); // the list came back short
  assert.equal(t.events.length, 0);
  t.fate.set('s1', { exchangeId: 's1', status: 'filled', filled: 1, average: 94.9, feeUsd: 0 });
  await t.see({});
  assert.match(t.texts(), /The sell stop or target for 1 BTC\/USDT:USDT waiting for 95 has filled at 94\.9/);
  await t.see({});
  await t.see({}, 60);
  assert.equal(t.events.length, 1, 'the closed position is the same news');
  // One the exchange dropped matters, one we canceled does not.
  for (const [id, ours] of [['s2', false], ['s3', true]] as const) {
    await t.see({ ...t.long(1), open: [{ ...stop, exchangeId: id }] });
    if (ours) t.guard.canceling(id);
    t.fate.set(id, { exchangeId: id, status: 'canceled', filled: 0, feeUsd: 0 });
    await t.see(t.long(1));
  }
  assert.equal(t.events.filter((e) => /gone without filling/.test(e.text)).length, 1);
});
test('what happened while the app was closed is noticed at the next start', async () => {
  const t = alone();
  await t.see(t.long(1));
  t.price(100);
  t.guard.close();
  const later = alone(t.dir);
  await later.see(later.long(1));
  later.price(80);
  assert.match(later.texts(), /-20\.00%, from 100 to 80/);
});
test('danger is told at half and at three quarters of the way', () => {
  const p = { amount: 1, entry: 100, leverage: 10 };
  assert.ok(Math.abs(lossShare(p, 95) - 0.5) < 1e-9);
  assert.equal(lossShare({ ...p, leverage: 1 }, 50), 0);
  assert.equal(lossShare({ ...p, liquidation: 80 }, 90), 0.5);
  assert.ok(Math.abs(lossShare({ amount: -1, entry: 100, liquidation: 120 }, 115) - 0.75) < 1e-9);
  assert.ok(lossShare(p, 110) < 0);
});
test('with leverage the alarm comes before the move is big', async () => {
  const t = alone();
  await t.see(t.long(1, { leverage: 20 }));
  for (const p of [100, 98, 97.5, 97.4, 96.2]) t.price(p);
  assert.equal(t.events.length, 2);
  assert.match(t.texts(), /gone 50% of the way to losing all its margin[^]*gone 76%/);
  assert.ok(t.events.every((e) => e.urgent));
});
test('options and predictions swing more before it is news', () => {
  assert.ok(isBig('BTC/USDT', 100, 97, 3) && !isBig('BTC/USDT', 100, 97.1, 3));
  assert.ok(!isBig('BTC/USD:BTC-270101-90000-C', 100, 80, 3) && isBig('BTC/USD:BTC-270101-90000-C', 100, 70, 3));
  assert.ok(!isBig('will-it-rain', 0.02, 0.04, 3) && isBig('will-it-rain', 0.4, 0.46, 3));
});
test('coins bought here count as open, coins the user just keeps do not, and off is off', async () => {
  const t = alone();
  t.records.push({ id: '1', account: 'a', symbol: 'ETH/USDT', side: 'buy', type: 'market', amount: 1, filled: 1, status: 'filled', source: 'AI', time: 1, feeUsd: 0, valueUsd: 9 });
  const view = { balances: [{ asset: 'ETH', total: 1, free: 1, usd: 1500 }, { asset: 'DOGE', total: 9, free: 9, usd: 900 }] };
  await t.see({ view });
  assert.deepEqual([...t.prices.keys()], ['ETH/USDT']);
  t.settings.on = false;
  await t.see({ view });
  assert.equal(t.prices.size, 0);
});
test('with something open, check-ins go on at night', () => {
  const h = { minutes: 60, from: '08:00', to: '22:00' };
  const night = new Date(2026, 0, 5, 3).getTime();
  assert.equal(isDue(h, 0, night), false);
  assert.equal(isDue(h, 0, night, true), true);
});

// ---- The whole engine, with a fake exchange and a scripted AI ----

async function whole(scripts: Record<string, Step[]>, ai = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
  const events: [string, any][] = [];
  const engine = new Engine(dir, {}, path.join(import.meta.dirname, '../playbooks'), (e, p) => events.push([e, p]));
  const mock = await mockModel(scripts);
  open.push(engine, mock);
  if (ai) engine.rpc.saveProvider({ provider: { id: 'm', name: 'm', kind: 'openai', baseUrl: mock.url, model: 'scripted' }, secrets: { apiKey: 'k' } });
  for (const a of [...engine.settings.accounts]) await engine.rpc.removeAccount({ id: a.id });
  let price = 100;
  const feeds = new Set<(t: any) => void>();
  Object.assign(engine.markets, {
    market: async (_: string, symbol: string) => ({ symbol, base: 'BTC', quote: 'USDT', taker: 0.001, maker: 0.001, limits: {} }),
    read: async () => ({ bids: [[price * 0.999, 1000]], asks: [[price, 1000]], time: Date.now() }),
    age: () => 0, usd: async (_: string, a: string) => (a === 'USDT' ? 1 : price),
    listen: (_: any, cb: any) => { feeds.add(cb); cb({ last: price }); return () => feeds.delete(cb); },
  });
  const orders = new Map<string, any>();
  const broker: any = {
    place: async (o: any) => { const id = `x${orders.size + 1}`; orders.set(id, { ...o, exchangeId: id, status: 'open', filled: 0, feeUsd: 0, time: 1 }); return { exchangeId: id, status: 'open', filled: 0, feeUsd: 0 }; },
    cancel: async (id: string) => void (orders.get(id).status = 'canceled'),
    status: async (id: string) => { const { status, filled, average } = orders.get(id); return { exchangeId: id, status, filled, average, feeUsd: 0 }; },
    state: async () => ({ balances: [{ asset: 'USDT', total: 1000, free: 1000 }], positions: [], open: [...orders.values()].filter((o) => o.status === 'open') }), close: async () => {},
  };
  const config = { id: 'demo', name: 'Demo', exchange: 'okx', env: 'sandbox' as const, limits: PAPER_LIMITS };
  engine.settings.accounts.push(config);
  engine.orders.accounts.set('demo', { config, broker, refreshed: 0 });
  await engine.orders.refresh('demo');
  const e = engine as any;
  const tell = async (later = 5000) => { e.tellEvents(Date.now() + later); for (let i = 0; i < 300; i++) { await tick(10); if (![...e.agents.values()].some((a: any) => a.busy)) return; } throw new Error('the agent did not finish'); };
  const buy = (origin: any = { kind: 'agent', label: 'AI' }) => engine.orders.submit([{ account: 'Demo', symbol: 'BTC/USDT', side: 'buy', type: 'limit', amount: 1, price: 99 }], origin);
  const fill = async (id = 'x1') => { Object.assign(orders.get(id), { status: 'filled', filled: 1, average: 99 }); await engine.orders.refresh('demo'); };
  return { engine, mock, orders, broker, tell, buy, fill, e, move: (p: number) => { price = p; for (const f of [...feeds]) f({ last: p }); }, notices: () => events.filter(([n]) => n === 'notice').map(([, p]) => p), said: () => JSON.stringify(mock.requests.at(-1)?.messages ?? '') };
}

test('a fill wakes the AI on the desk that sent the order, and its answer reaches the user', async () => {
  const t = await whole({ 'has filled': [{ calls: [{ name: 'portfolio', args: {} }] }, { text: 'Your buy filled at 99. I set a stop at 95.' }] });
  t.engine.rpc.addDesk({});
  const second = t.engine.snapshot().desks[1].id;
  await t.buy({ kind: 'agent', label: 'AI', deskId: second });
  await tick(20);
  await t.fill();
  await t.tell();
  assert.match(t.said(), /Something happened to what is open.*Demo, .*The buy limit order ord_\S+ for 1 BTC\/USDT has filled at 99\./);
  assert.ok(t.engine.snapshot().desks[1].chat.some((c) => c.text.startsWith('Your buy filled')));
  assert.equal(t.notices().at(-1).text, 'Your buy filled at 99. I set a stop at 95.');
  assert.equal(t.notices().at(-1).deskId, second);
});
test('several things at once are one wake, and "nothing new" stays quiet but is remembered', async () => {
  const t = await whole({ 'Something happened': [{ text: 'NOTHING_NEW' }] });
  await t.buy();
  await t.buy();
  await tick(20);
  t.move(90);
  await t.fill('x1');
  await t.fill('x2');
  const before = t.notices().length;
  await t.tell();
  assert.equal(t.mock.requests.length, 1);
  assert.match(t.said(), /moved -10\.00%.*has filled.*has filled/);
  assert.equal(t.notices().length, before);
  assert.equal(t.e.agents.values().next().value.history.messages.length, 2);
});
test('orders the app cancels, and orders of a strategy, wake nobody', async () => {
  const t = await whole({});
  const [o] = await t.buy();
  await t.engine.orders.cancel(o.id);
  await t.buy({ kind: 'strategy', label: 'Grid' });
  await t.fill('x2');
  await t.tell();
  assert.equal(t.mock.requests.length, 0);
});
test('an order the exchange cancels wakes the AI', async () => {
  const t = await whole({});
  await t.buy();
  t.orders.get('x1').status = 'canceled';
  await t.engine.orders.refresh('demo');
  await t.tell();
  assert.match(t.said(), /was canceled, and not by this app\. Nothing had filled/);
});
test('past the hourly limit the user hears it from the app, and the AI when it may wake again', async () => {
  const t = await whole({});
  await t.buy();
  await tick(20);
  t.e.wakes = Array(12).fill(Date.now());
  t.move(90);
  await t.tell();
  assert.equal(t.notices().filter((n) => /moved/.test(n.text)).length, 0);
  await t.tell(61_000);
  await t.tell(62_000);
  assert.equal(t.notices().filter((n) => /moved/.test(n.text)).length, 1);
  t.e.wakes = [];
  await t.tell(63_000);
  assert.match(t.said(), /moved -10/);
});
test('without an AI, or when it fails, the user is told', async () => {
  const t = await whole({}, false);
  await t.buy();
  await tick(20);
  t.move(90);
  await t.tell();
  assert.match(t.notices().at(-1).text, /moved -10/);
  const u = await whole({ 'Something happened': [{ fail: { status: 401, message: 'bad key' } }] });
  await u.buy();
  await tick(20);
  u.move(90);
  await u.tell();
  assert.match(u.notices().at(-1).text, /moved -10.*The AI could not look at it: .*rejected the key/);
});
test('an exchange that stops answering is told after ten minutes, once', async () => {
  const t = await whole({});
  await t.buy();
  await tick(20);
  const account = t.engine.settings.accounts[0];
  for (const minutes of [0, 5, 11, 12]) t.e.unreachable(account, 'NetworkError', Date.now() + minutes * 60_000);
  assert.equal(t.notices().filter((n) => /cannot be read/.test(n.title)).length, 1);
});
test('the AI sees what is open at every turn, and the user can change the size of a big move', async () => {
  const t = await whole({});
  await t.buy();
  await tick(20);
  const desk = t.engine.snapshot().desks[0].id;
  t.engine.rpc.chat({ deskId: desk, text: 'hello' });
  await tick(200);
  assert.match(t.said(), /open\\":\[\{.*BTC\/USDT/);
  t.engine.rpc.saveGuard({ on: true, pct: '20' });
  t.move(85);
  assert.equal(t.e.events.length, 0);
  t.move(79);
  assert.equal(t.e.events.length, 1);
  assert.throws(() => t.engine.rpc.saveGuard({ on: true, pct: 0 }), /between/);
});
