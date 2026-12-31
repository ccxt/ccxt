import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { PaperBroker, type Booked } from '../src/engine/brokers';
import { readPast, sweep } from '../src/engine/history';
import { Store } from '../src/engine/store';
import { readLedger, summarise, type Fill, type JournalEvent, type OrderNote } from '../src/shared/journal';
import { wholeApp } from './fake-exchange';

const open: { close(): unknown }[] = [];
after(() => Promise.all(open.map((o) => o.close())));
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
let n = 0;
const T0 = new Date(2026, 5, 1, 12).getTime();
const spot = (side: 'buy' | 'sell', amount: number, price: number, more: Partial<Fill> = {}): Fill => ({ kind: 'fill', id: `f${++n}`, time: T0 + n * 60_000, symbol: 'BTC/USDT', side, amount, price, base: 'BTC', quote: 'USDT', unit: 1, feeUsd: 0, order: `o${n}`, ...more });
const perp = (side: 'buy' | 'sell', amount: number, price: number, more: Partial<Fill> = {}) => spot(side, amount, price, { symbol: 'ETH/USDT:USDT', base: undefined, contract: true, size: 0.1, ...more });
const account = (events: JournalEvent[], before?: Record<string, number>) => readLedger([{ id: 'a', name: 'A', events, before }]);
const sum = (events: JournalEvent[], before?: Record<string, number>) => summarise(account(events, before), 0, Date.now() + 1e12, () => 'A');

test('spot: average cost, a fee taken in the coin, and crumbs do not keep a trade open', () => {
  // Bought 1 at 100 and 1 at 200, 0.1% taken in coins, then sold all that was left at 180.
  const events = [spot('buy', 1, 100, { feeUsd: 0.1, feeBase: 0.001 }), spot('buy', 1, 200, { feeUsd: 0.2, feeBase: 0.001 }), spot('sell', 1.998, 180, { feeUsd: 0.36 })];
  const r = sum(events);
  // Cash: -300 +359.64 -0.36
  near(r.netUsd, 59.28);
  near(r.feesUsd, 0.66);
  assert.equal(r.trades, 1);
  assert.equal(r.trips[0].closed, events[2].time);
  assert.equal(r.wins, 1);
  const part = sum([spot('buy', 1, 100, { feeUsd: 0.1, feeBase: 0.001 }), spot('sell', 0.998, 110)]);
  assert.equal(part.trades, 1, '0.001 left over is not an open trade');
});

test('derivatives: contract size, shorts, funding, a turn from long to short, and coin-settled contracts', () => {
  const short = sum([perp('sell', 10, 2000, { feeUsd: 1 }), { kind: 'funding', id: 'x', time: T0 + (n + 1) * 60_000 - 1, symbol: 'ETH/USDT:USDT', usd: 0.5 }, perp('buy', 10, 1900, { feeUsd: 0.95 })]);
  near(short.grossUsd, 100);
  near(short.netUsd, 100 + 0.5 - 1.95);
  near(short.trips[0].fundingUsd, 0.5);
  assert.equal(short.trips[0].side, 'short');
  const turned = sum([perp('buy', 10, 2000), perp('sell', 15, 2100), perp('buy', 5, 2200)]);
  near(turned.netUsd, 100 - 50);
  assert.deepEqual(turned.trips.map((t) => t.side), ['short', 'long']);
  // 100 contracts of $100, long from 50,000 to 55,000: 10,000/50,000 - 10,000/55,000 coins, at 55,000.
  const inverse = sum([perp('buy', 100, 50_000, { size: 100, inverse: true, unit: 50_000 }), perp('sell', 100, 55_000, { size: 100, inverse: true, unit: 55_000 })]);
  near(inverse.netUsd, (10_000 / 50_000 - 10_000 / 55_000) * 55_000);
});

test('what was held before the journal starts is left out and named, never guessed', () => {
  const coins = account([spot('sell', 1, 100), spot('buy', 1, 100), spot('sell', 1, 120)]);
  assert.deepEqual(coins.unmatched.map((u) => [u.asset, u.usd]), [['BTC', 100]]);
  near(coins.flows.reduce((s, f) => s + f.gross, 0), 20);
  // Long 5 before; selling 5 closes it. Without knowing that, it would look like a new short.
  const closed = account([perp('sell', 5, 2000), perp('buy', 2, 2000), perp('sell', 2, 2010)], { 'ETH/USDT:USDT': 5 });
  assert.equal(closed.unmatched.length, 1);
  assert.equal(closed.trips.length, 1);
  near(closed.flows.reduce((s, f) => s + f.gross, 0), 2);
});

test('buying one coin with another also sells the other', () => {
  const r = sum([spot('buy', 1, 50_000), spot('buy', 10, 0.05, { symbol: 'ETH/BTC', base: 'ETH', quote: 'BTC', unit: 60_000 }), spot('sell', 10, 3100, { symbol: 'ETH/USDT', base: 'ETH' }), spot('sell', 0.5, 60_000)]);
  // Half a coin gained 5,000 when it paid for ETH, ETH gained 1,000, the other half 5,000.
  near(r.netUsd, 11_000);
});

test('a result belongs to whoever opened the trade, and exchange fills win over our own record of the order', () => {
  const note = (order: string, x: Partial<OrderNote>): OrderNote => ({ ...spot('buy', 1, 100), ...x, kind: 'order', id: `order:${order}`, order, origin: 'strategy', source: 'Trend' } as OrderNote);
  const events = [spot('buy', 1, 100, { order: 'A' }), note('A', { feeUsd: 9 }), spot('sell', 1, 90, { order: 'exit at the exchange' })];
  const r = sum(events);
  near(r.netUsd, -10);
  assert.deepEqual(r.by.source.map((x) => [x.key, x.trades]), [['Trend', 1]]);
  // Without a list from the exchange, the record of the order stands in.
  near(sum([note('B', { feeUsd: 1 }), spot('sell', 1, 90)]).netUsd, -11);
});

test('a strategy is judged on its own trades, even when you hold the same coin', () => {
  const bot = (order: string, side: 'buy' | 'sell'): OrderNote => ({ ...spot(side, 1, 0), kind: 'order', order, origin: 'strategy', source: 'Bot' });
  const mine = spot('buy', 5, 100);
  const buy = spot('buy', 1, 200, { feeUsd: 0.2, feeBase: 0.001 });
  const sell = spot('sell', 0.999, 220, { feeUsd: 0.22 });
  const events = [mine, buy, sell, bot(buy.order!, 'buy'), bot(sell.order!, 'sell')];
  const r = sum(events);
  const row = r.by.source.find((x) => x.key === 'Bot')!;
  near(row.net, 0.999 * 20 - 0.42);
  assert.deepEqual([r.trades, r.wins, row.trades], [1, 1, 1]);
  near(account(events).open.reduce((t, l) => t + l.amount, 0), 5, 1e-9);
  // Selling more than the strategy holds goes on into what you hold.
  const more = sum([mine, buy, { ...sell, amount: 2.999, id: 'big' }, bot(buy.order!, 'buy'), bot(sell.order!, 'sell')]);
  near(more.grossUsd, 0.999 * 20 + 2 * 120);
  // The same on derivatives, with the funding shared by size.
  const p = perp('buy', 10, 2000), q = perp('sell', 10, 2100);
  const mixed = sum([{ ...perp('buy', 30, 1000), time: p.time - 10 }, p, { kind: 'funding', id: 'fs', time: p.time + 1, symbol: 'ETH/USDT:USDT', usd: 4 }, q, bot(p.order!, 'buy'), bot(q.order!, 'sell')]);
  near(mixed.by.source.find((x) => x.key === 'Bot')!.net, 100 + 1);
});

test('all pages are read, whichever end an exchange starts from', async () => {
  const all = Array.from({ length: 537 }, (_, i) => ({ id: String(i), t: 1000 + Math.floor(i * 1.7) }));
  for (const newest of [true, false]) for (const window of [undefined, 200]) {
    const budget = { left: 200, short: false };
    const rows = await sweep(async (a, b) => { const hit = all.filter((r) => r.t >= a && r.t <= b); return newest ? hit.slice(-50) : hit.slice(0, 50); }, (r) => r.id, (r) => r.t, { from: 0, to: 5000, window, page: 50 }, budget);
    assert.equal(rows.length, 537, `${newest} ${window}`);
    assert.equal(budget.short, false);
  }
  const deaf = { left: 200, short: false };
  await sweep(async () => all.slice(-50), (r) => r.id, (r) => r.t, { from: 0, to: 5000, page: 50 }, deaf);
  assert.equal(deaf.short, true, 'an exchange that ignores the range is reported');
});

test('history: market by market where the exchange wants it, funding apart, and what is missing is said', async () => {
  const now = Date.now();
  const swap = { swap: true, contract: true, settle: 'USDT', contractSize: 0.1 };
  const asked: any[] = [];
  const row = (symbol: string, id: string, side: string, amount: number, extra = {}) => ({ symbol, id, order: id, timestamp: now - 5000, side, amount, price: 10, fee: { cost: 0.1, currency: 'BNB' }, info: {}, ...extra });
  const ex: any = {
    has: { fetchMyTrades: true, fetchFundingHistory: true, fetchPositions: true },
    markets: { 'A/USDT': { spot: true, base: 'A', quote: 'USDT' }, 'B/USDT:USDT': swap },
    features: { spot: { fetchMyTrades: { limit: 100, untilDays: 7, symbolRequired: true } }, swap: { linear: { fetchMyTrades: { limit: 100, daysBack: 30, untilDays: 7, symbolRequired: false } } } },
    fetchMyTrades: async (symbol: any, since: number, _: number, p: any) => { asked.push([symbol, p.type]); if (p.until < now - 6000) return []; return symbol ? [row(symbol, '1', 'buy', 2)] : [row('B/USDT:USDT', '2', 'sell', 3), row('B/USDT:USDT', '3', 'buy', 3, { info: { execType: 'Funding' } })]; },
    fetchFundingHistory: async () => [{ symbol: 'B/USDT:USDT', id: 'f', timestamp: now - 4000, amount: -0.2, code: 'USDT' }],
    fetchPositions: async () => [{ symbol: 'B/USDT:USDT', contracts: 4, side: 'long' }],
  };
  const past = await readPast(ex, 'someone', now - 90 * 86_400_000, [], ['A']);
  assert.deepEqual(past.trades.map((t) => [t.symbol, t.side, t.amount, t.contract, t.size]), [['A/USDT', 'buy', 2, undefined, undefined], ['B/USDT:USDT', 'sell', 3, true, 0.1]]);
  assert.deepEqual(past.funding.map((f) => f.amount), [-0.2]);
  assert.deepEqual(past.positions, { 'B/USDT:USDT': 4 });
  assert.match(past.missing.join('\n'), /spot trades only market by market/);
  assert.ok(asked.some((a) => a[0] === undefined && a[1] === 'swap'));
});

test('the journal of a paper account adds up to the change of its equity, through random trading, funding and liquidation', async () => {
  let price = 100;
  let rate = 0.0003;
  let next = 1;
  const markets: any = {
    market: async (_: string, symbol: string) => (symbol.includes(':') ? { symbol, contract: true, swap: true, settle: 'USDT', contractSize: 0.1, taker: 0.0005, maker: 0.0002 } : { symbol, base: 'BTC', quote: 'USDT', taker: 0.001, maker: 0.0008 }),
    read: async () => ({ bids: [[price * 0.9995, 1e6]], asks: [[price * 1.0005, 1e6]] }), usd: async (_: string, a: string) => (a === 'USDT' ? 1 : price), fundingRate: async () => ({ rate, next, mark: price }),
  };
  const events: Booked[] = [];
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'journal-')));
  const broker: any = new PaperBroker({ id: 'p', name: 'P', exchange: 'okx', env: 'paper', limits: {} as any }, markets, store, () => {}, (e) => events.push(e));
  clearInterval(broker.timer);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const equity = async () => { const s = await broker.state(); return s.balances.reduce((t: number, b: any) => t + b.total * (b.asset === 'USDT' ? 1 : price), 0) + s.positions.reduce((t: number, p: any) => t + p.unrealizedUsd, 0); };
  for (let i = 0; i < 400; i++) {
    price *= 1 + (random() - 0.5) * 0.04;
    const contract = random() < 0.6;
    await broker.place({ account: 'p', symbol: contract ? 'BTC/USDT:USDT' : 'BTC/USDT', side: random() < 0.5 ? 'buy' : 'sell', type: 'market', amount: Math.ceil(random() * (contract ? 200 : 10)), leverage: contract ? 5 : undefined }).catch(() => {});
    if (i % 5 === 0) { broker.data.positions['BTC/USDT:USDT'] && (broker.data.positions['BTC/USDT:USDT'].lastFunding ??= 1); next++; rate = (random() - 0.5) * 0.001; }
    await broker.settle();
  }
  const check = async () => {
    const ledger = readLedger([{ id: 'p', name: 'P', events }]);
    const r = summarise(ledger, 0, Date.now() + 1000, () => 'P');
    const left = ledger.open.reduce((s, l) => s + l.amount * (price * (l.contract ? 1 : 1) - l.entry) * (l.contract ? 0.1 : 1), 0);
    near(10_000 + r.netUsd + left, await equity(), 1e-3);
    return r;
  };
  const r = await check();
  assert.ok(r.trades >= 5 && Math.abs(r.fundingUsd) > 0.01, `something happened: ${r.trades} ${r.fundingUsd}`);
  const side = 'buy';
  await broker.place({ account: 'p', symbol: 'BTC/USDT:USDT', side, type: 'market', amount: 2500, leverage: 5 }).catch(() => {});
  assert.ok(broker.data.positions['BTC/USDT:USDT']);
  price *= broker.data.positions['BTC/USDT:USDT'].amount > 0 ? 0.01 : 100;
  await broker.settle();
  assert.equal(broker.data.positions['BTC/USDT:USDT'], undefined, 'liquidated');
  await check();
});

test('in the app: fills land in the journal by who traded, and survive a restart', async () => {
  const app = await wholeApp(open, {}, false);
  await app.buy({ kind: 'strategy', label: 'Dip buyer' });
  await app.fill();
  await app.engine.orders.submit([{ account: 'Demo', symbol: 'BTC/USDT', side: 'sell', type: 'limit', amount: 1, price: 100 }], { kind: 'user', label: 'You' });
  Object.assign(app.orders.get('x2'), { status: 'filled', filled: 1, average: 109 });
  await app.engine.orders.refresh('demo');
  await new Promise((r) => setTimeout(r, 50));
  const v: any = app.engine.rpc.journal({ days: 7 });
  near(v.netUsd, 10);
  assert.equal(v.scope, 'practice');
  assert.deepEqual(v.by.source.map((r: any) => r.key), ['Dip buyer']);
  assert.equal(fs.readFileSync(path.join(app.dir, 'journal/demo.jsonl'), 'utf8').trim().split('\n').length, 2);
  assert.throws(() => app.engine.rpc.journal({ scope: 'nobody' }), /No account/);
});
