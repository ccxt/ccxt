import assert from 'node:assert/strict';
import path from 'node:path';
import { after, test } from 'node:test';
import { ExchangeBroker } from '../src/engine/brokers';
import { Engine, PAPER_LIMITS } from '../src/engine/engine';
import { Markets, perpetual } from '../src/engine/markets';
import type { Limits, OrderIntent } from '../src/shared/types';
import { wholeApp } from './fake-exchange';

const open: { close(): unknown }[] = [];
after(async () => { for (const o of open) await o.close(); });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (what: () => unknown, name: string) => { for (let i = 0; i < 400; i++) { if (await what()) return; await wait(10); } throw new Error(`never happened: ${name}`); };

const PERP = 'BTC/USD:USD-310404';
/** A paper account with 5,000 dollars on a fake OKX Europe, holding contracts and coins like a real one would. */
async function desk(limits: Partial<Limits> = {}, start: Record<string, number> = { USD: 5000 }) {
  const t = await wholeApp(open, {}, false);
  const px = { now: 100 };
  const old = (t.engine.markets as any).market;
  Object.assign(t.engine.markets, {
    market: async (e: string, symbol: string) => (symbol.includes(':')
      ? { symbol, base: 'BTC', quote: 'USD', settle: 'USD', type: 'future', future: true, contract: true, linear: true, contractSize: 0.1, taker: 0, maker: 0, limits: {}, expiry: Date.now() + 1e11, info: { ruleType: 'xperp' } }
      : { ...(await old(e, symbol)), quote: 'USD', taker: 0, maker: 0, limits: { cost: { min: 1 } } }),
    usd: async (_: string, a: string) => (a === 'USD' ? 1 : px.now),
    fundingRate: async () => undefined, support: async () => ({ market: 'future', known: false, timeInForce: [], leverage: true }),
  });
  await t.engine.rpc.removeAccount({ id: 'demo' });
  const account = { id: 'p', name: 'Paper', exchange: 'myokx', env: 'paper' as const, limits: { ...PAPER_LIMITS, maxOrderUsd: 50_000, maxDailyLossUsd: 10_000, totalLossUsd: 2500, ...limits }, paperStart: start };
  await t.engine.rpc.saveAccount({ account });
  (t.engine.orders.lossStop as any).pace = 4;
  const move = (p: number) => { px.now = p; t.move(p); return t.engine.orders.refresh('p'); };
  const send = async (o: Partial<OrderIntent>) => { const [r] = await t.engine.orders.submit([{ account: 'p', symbol: PERP, side: 'buy', type: 'market', amount: 100, ...o }], { kind: 'agent', label: 'AI' }); await t.engine.orders.refresh('p'); return r; };
  const count = () => t.engine.settings.accounts.find((a) => a.id === 'p')!.limits.lossCount;
  return { ...t, move, send, count, account, view: () => t.engine.orders.find('p').view!, state: () => t.engine.orders.find('p').state! };
}

test('a total loss closes everything, stops the strategies, and nothing new opens until the user counts again', async () => {
  const t = await desk();
  assert.equal(t.count()?.from, 5000);
  const s = await t.engine.strategies.save({ deskId: 'd', name: 'S', accounts: ['p'], everySeconds: 100, inputs: [], params: {}, code: 'function onTick() { return {}; }' } as any);
  await t.engine.strategies.start(s.id);
  // 100 coins in 1,000 contracts, more than the book takes at once.
  for (const _ of [1, 2]) assert.equal((await t.send({ amount: 500, leverage: 10, stopLoss: { triggerPrice: 20 } })).status, 'filled');
  assert.equal((await t.send({ symbol: 'BTC/USD', amount: 10 })).status, 'filled');
  assert.equal((await t.send({ type: 'limit', price: 60, amount: 1 })).status, 'open');
  await t.move(80);
  await wait(30);
  await t.move(80);
  assert.ok(!t.count()!.hit, 'down 2,200 is not 2,500');
  await t.move(74);
  await until(() => t.count()?.hit?.done, 'closed');
  assert.deepEqual([t.state().positions.length, t.state().open.length, t.view().balances.some((b) => b.asset === 'BTC')], [0, 0, false]);
  assert.equal(t.engine.strategies.get(s.id).status, 'stopped');
  await assert.rejects(t.engine.strategies.start(s.id), /total-loss stop was reached/);
  await assert.rejects(t.engine.orders.submit([{ account: 'p', symbol: PERP, side: 'buy', type: 'market', amount: 1 }], { kind: 'user', label: 'You' }), /total-loss stop was reached/);
  // Changing the amount does not lift it. Only the user's own button does.
  await t.engine.rpc.saveAccount({ account: { ...t.account, limits: { ...t.account.limits, totalLossUsd: 4000, lossCount: undefined } } });
  assert.ok(t.count()?.hit?.done);
  await t.engine.rpc.saveAccount({ account: { ...t.account, limits: { ...t.account.limits, totalLossUsd: 1000 } } });
  await t.engine.rpc.restartLossCount({ id: 'p' });
  assert.ok(t.count()!.from < 2500 && !t.count()!.hit);
  assert.equal((await t.send({ amount: 1 })).status, 'filled');
});

test('one bad reading, a missing price or missing positions close nothing', async () => {
  const t = await desk();
  await t.send({ symbol: 'BTC/USD', amount: 40 });
  const { broker } = t.engine.orders.find('p');
  const real = broker.state.bind(broker);
  broker.state = async () => ({ balances: [], positions: [], open: [] });
  await t.engine.orders.refresh('p');
  broker.state = real;
  await t.engine.orders.refresh('p');
  await wait(40);
  assert.ok(!t.count()!.hit, 'one reading');
  const usd = t.engine.markets.usd;
  (t.engine.markets as any).usd = async (_: string, a: string) => { if (a === 'USD') return 1; throw new Error('nobody quotes it'); };
  for (let i = 0; i < 4; i++) { await t.engine.orders.refresh('p'); await wait(15); }
  assert.equal(t.view().equityUsd, 5000);
  assert.ok(!t.count()!.hit, 'no price');
  t.engine.markets.usd = usd;
  broker.state = async () => ({ balances: [], positions: [], positionsFailed: true, open: [] });
  for (let i = 0; i < 4; i++) { await t.engine.orders.refresh('p'); await wait(15); }
  assert.ok(!t.count()!.hit, 'no positions');
  (t.engine.orders.lossStop as any).blind.get('p').since -= 11 * 60_000;
  await t.engine.orders.refresh('p');
  assert.ok(t.notices().some((n) => /cannot see the account/.test(n.title)));
});

test('coins the user held before stay, and the count waits for the money', async () => {
  const t = await desk({ totalLossUsd: 1000 }, { USD: 500, BTC: 3 });
  assert.equal(t.count(), undefined); // $800 cannot lose $1,000
  (t.engine.orders.find('p').broker as any).data.cash.USD = 5000;
  await t.engine.orders.refresh('p');
  assert.equal(t.count()!.from, 5300);
  await t.send({ symbol: 'BTC/USD', amount: 20 });
  await t.move(50);
  await until(() => t.count()?.hit?.done, 'closed');
  assert.equal(t.view().balances.find((b) => b.asset === 'BTC')!.total, 3);
});

test('what cannot be closed at once is tried again, also after a restart', async () => {
  const t = await desk();
  await t.send({ amount: 500, leverage: 10 });
  const { broker } = t.engine.orders.find('p');
  let refused = 0;
  broker.place = async () => { refused++; throw new Error('busy'); };
  await t.move(40);
  await until(() => refused >= 2, 'tried twice');
  assert.ok(t.count()!.hit && !t.count()!.hit!.done);
  await t.engine.close();
  const again = new Engine(t.dir, {}, path.join(import.meta.dirname, '../playbooks'), () => {});
  open.push(again);
  Object.assign(again.markets, { market: t.engine.markets.market, read: t.engine.markets.read, usd: t.engine.markets.usd, age: () => 0, fundingRate: async () => undefined });
  await again.orders.refresh('p');
  await until(() => again.settings.accounts.find((a) => a.id === 'p')!.limits.lossCount?.hit?.done, 'closed after the restart');
  assert.equal(again.orders.find('p').state!.positions.length, 0);
});

test('X-Perps: funding, dollar margin, and 10x at most', async () => {
  const t = await desk({ totalLossUsd: 0 });
  let next = Date.now() + 60;
  (t.engine.markets as any).fundingRate = async () => ({ rate: 0.01, next });
  await t.send({ amount: 100 }); // 10 coins, $1,000
  const broker = t.engine.orders.find('p').broker as any;
  await broker.settle();
  next += 1000;
  await wait(80);
  await broker.settle();
  assert.ok(Math.abs(broker.data.cash.USD - 4990) < 0.1, String(broker.data.cash.USD));
  const poor = await desk({ totalLossUsd: 0 }, { USDT: 5000 });
  assert.match((await poor.send({})).error!, /settles in USD, and this paper account holds USDT/);
  assert.ok(perpetual({ swap: true }) && perpetual({ future: true, info: { ruleType: 'xperp' } }) && !perpetual({ future: true, info: { ruleType: 'normal' } }));
  const markets = new Markets();
  open.push(markets);
  Object.assign(markets, { exchange: async () => ({ has: { setLeverage: true }, featureValue: () => undefined, markets: { [PERP]: { type: 'future', contract: true, info: { ruleType: 'xperp' }, limits: { leverage: { max: 50 } } } } }) });
  assert.equal((await markets.support('myokx', PERP)).maxLeverage, 10);
  assert.equal((await markets.support('okx', PERP)).maxLeverage, 50);
});

test('OKX: open profit counts once, and a debt counts too', async () => {
  const broker = new ExchangeBroker({ id: 'o', name: 'o', exchange: 'myokx', env: 'live', limits: PAPER_LIMITS }, {}, { usd: async () => 1 } as any) as any;
  broker.ready = Promise.resolve();
  Object.assign(broker.ex, {
    fetchBalance: async () => ({ total: { USD: -30, EUR: 100 }, free: {}, info: { data: [{ details: [{ ccy: 'USD', upl: '-20' }, { ccy: 'EUR', upl: '' }] }] } }),
    fetchPositions: async () => [{ symbol: PERP, contracts: 1, side: 'long', unrealizedPnl: -20, marginMode: 'cross' }], fetchOpenOrders: async () => [],
  });
  const s = await broker.state();
  assert.deepEqual(s.balances.map((b: any) => [b.asset, b.total]), [['USD', -10], ['EUR', 100]]);
  assert.equal(s.positions[0].unrealizedUsd, -20);
  await broker.close();
});

test('strategies start again after a restart only if the user chose that, and once the account answers', async () => {
  for (const resume of [false, true]) {
    const t = await desk({ totalLossUsd: 0 });
    t.engine.rpc.saveRunning({ resume });
    const s = await t.engine.strategies.save({ deskId: 'd', name: 'S', accounts: ['p'], everySeconds: 100, inputs: [], params: {}, code: 'function onTick() { return {}; }' } as any);
    await t.engine.strategies.start(s.id);
    await t.engine.close();
    const told: any[] = [];
    const again = new Engine(t.dir, {}, path.join(import.meta.dirname, '../playbooks'), (e, p) => e === 'notice' && told.push(p));
    open.push(again);
    Object.assign(again.markets, { market: t.engine.markets.market, read: t.engine.markets.read, usd: t.engine.markets.usd, age: () => 0 });
    assert.equal(again.strategies.get(s.id).status, 'stopped');
    if (!resume) {
      await wait(100);
      assert.equal(again.strategies.get(s.id).status, 'stopped');
      assert.match(again.strategies.get(s.id).error!, /app was closed/);
      continue;
    }
    // The first look came before the account had answered.
    (again.strategies as any).store.write('resumed.json', []);
    await again.orders.refresh('p');
    await again.strategies.resume(1000, 20);
    assert.equal(again.strategies.get(s.id).status, 'running');
    assert.ok(told.some((n) => n.title === 'Strategies started again'));
  }
});

test('a strategy that takes the app down again and again is left stopped', async () => {
  const t = await desk({ totalLossUsd: 0 });
  t.engine.rpc.saveRunning({ resume: true });
  const s = await t.engine.strategies.save({ deskId: 'd', name: 'S', accounts: ['p'], everySeconds: 100, inputs: [], params: {}, code: 'function onTick() { return {}; }' } as any);
  (t.engine.strategies as any).interrupted.add(s.id);
  t.engine.store.write('resumed.json', [1, 2, 3].map((m) => Date.now() - m * 60_000));
  await t.engine.strategies.resume(1000, 20);
  assert.equal(t.engine.strategies.get(s.id).status, 'stopped');
  assert.match(t.engine.strategies.get(s.id).error!, /several times/);
});
