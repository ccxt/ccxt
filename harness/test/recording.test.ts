import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import zlib from 'node:zlib';
import { diff, folderOf, hourName, patch, type Level, type Row } from '../src/shared/recording';
import { Engine } from '../src/engine/engine';
import type { FeedSpec } from '../src/engine/markets';
import { parseRows, Reader, Recorder } from '../src/engine/recorder';
import { runReplay, type ReplayInput } from '../src/engine/replay';
import { Store } from '../src/engine/store';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'recording-'));
const T0 = Date.parse('2026-12-01T10:00:00Z');
const spot = { type: 'spot', base: 'BTC', quote: 'USDT', contract: false, inverse: false, contractSize: 1, taker: 0.001, maker: 0.0005 };
const swap = { ...spot, type: 'swap', settle: 'USDT', contract: true, contractSize: 0.01 };
/** Rows with times relative to T0, as files on disk. */
function tape(rows: any[], over: any = {}, dir = temp()) {
  const byHour = new Map<string, any[]>();
  for (const [kind, t, ...rest] of rows) {
    const hour = hourName(T0 + t);
    byHour.set(hour, [...(byHour.get(hour) ?? []), [kind, T0 + t, ...rest]]);
  }
  const files = [...byHour].map(([hour, list]) => {
    const header = { format: 'ccxt-recording', version: 1, exchange: 'x', symbol: 'BTC/USDT', hour, depth: 20, channels: ['book', 'trades'], market: spot, source: 'test', ...over };
    const file = path.join(dir, `${hour}.jsonl.gz`);
    fs.writeFileSync(file, zlib.gzipSync([header, ...list].map((l) => JSON.stringify(l)).join('\n') + '\n'));
    return file;
  });
  return new Reader(files);
}
const beats = (seconds: number) => Array.from({ length: Math.floor(seconds / 30) }, (_, i) => ['h', (i + 1) * 30_000]);
const book = (t: number, bid: number, ask: number, size = 1) => ['s', t, null, null, [[bid, size], [bid - 1, 5]], [[ask, size], [ask + 1, 5]]];
const byTime = (rows: any[]) => rows.sort((a, b) => a[1] - b[1]);
const replay = (code: string, readers: Record<string, Reader>, over: Partial<ReplayInput> = {}) => runReplay({
  code, params: {}, everySeconds: 1, from: T0, to: T0 + 60_000, delayMs: 250, candles: new Map(), readers: new Map(Object.entries(readers)),
  inputs: Object.keys(readers).map((k, i) => ({ id: `b${i}`, kind: 'book' as const, exchange: k.split('|')[0], symbol: k.split('|')[1] })),
  accounts: [{ name: 'P', exchange: 'x', start: { USDT: 10_000 } }], ...over,
});
const once = (order: string) => `function onTick(ctx) { if (ctx.state.sent) return; ctx.state.sent = true; return { orders: [${order}] }; }`;
const near = (a: number, b: number, message?: string) => assert.ok(Math.abs(a - b) < 1e-6, `${message ?? ''} ${a} is not ${b}`);

test('changes rebuild the exact book', () => {
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const side of ['bids', 'asks'] as const) {
    const make = (): Level[] => [...new Map(Array.from({ length: 15 }, () => [Math.round(random() * 40) / 2, Math.ceil(random() * 9)] as Level))].sort((a, b) => (side === 'bids' ? b[0] - a[0] : a[0] - b[0]));
    let old = make();
    const live = structuredClone(old);
    for (let i = 0; i < 200; i++) {
      const next = make();
      patch(side, live, diff(old, next));
      assert.deepEqual(live, next);
      old = next;
    }
  }
});

test('a market order meets the book after the delay, walks its depth and pays the fee', async () => {
  // The price moves from 100 to 102 in the 250 ms the order is on its way.
  const r = await replay(once(`{ account: 'P', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 2 }`), { 'x|BTC/USDT': tape([book(0, 99, 100), book(100, 101, 102), ...beats(60)]) });
  // 1 at 102 and 1 at 103, plus 0.1%.
  near(r.balances.P.USDT, 10_000 - 205 * 1.001);
  near(r.feesUsd, 0.205);
  near(r.slippageBps, ((205 - 2 * 99.5) / 205) * 10_000);
  assert.equal(r.orders.filled, 1);
});
test('the same size cannot be taken twice until the book changes', async () => {
  const code = `function onTick(ctx) { ctx.state.n = (ctx.state.n || 0) + 1; if (ctx.state.n <= 2) return { orders: [{ account: 'P', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 1 }] }; }`;
  const still = await replay(code, { 'x|BTC/USDT': tape([book(0, 99, 100), ...beats(60)]) });
  near(still.balances.P.USDT, 10_000 - (100 + 101) * 1.001);
  const refilled = await replay(code, { 'x|BTC/USDT': tape([book(0, 99, 100), ['d', 600, null, null, [], [[100, 1.5]]], ...beats(60)]) });
  near(refilled.balances.P.USDT, 10_000 - 200 * 1.001);
});
test('a resting order waits for the queue ahead of it, then pays the maker fee', async () => {
  const code = once(`{ account: 'P', symbol: 'BTC/USDT', side: 'buy', type: 'limit', price: 99, amount: 1 }`);
  const rows = (sold: number, more: any[] = []) => ({ 'x|BTC/USDT': tape(byTime([book(0, 99, 100, 3), ['t', 5000, null, '1', 99, sold, 's'], ...more, ...beats(60)])) });
  assert.equal((await replay(code, rows(3))).orders.filled, 0, 'the three ahead of us were served');
  const part = await replay(code, rows(3.4));
  near(part.balances.P.BTC, 0.4);
  assert.deepEqual([part.orders.partlyFilled, part.orders.open], [1, 1]);
  const full = await replay(code, rows(4));
  near(full.balances.P.USDT, 10_000 - 99 * 1.0005);
  near(full.takerUsd, 0);
  // Buyers lifting the ask do not fill a bid. A sale below our price does, without waiting.
  assert.equal((await replay(code, rows(0.1, [['t', 6000, null, '2', 99, 50, 'b']]))).orders.filled, 0);
  assert.equal((await replay(code, rows(0.1, [['t', 6000, null, '2', 98.5, 1, 's']]))).orders.filled, 1);
  // When the level shrinks below our place in the queue, we have moved up.
  assert.equal((await replay(code, rows(0.1, [['d', 7000, null, null, [[99, 0.5]], []], ['t', 8000, null, '3', 99, 1.5, 's']]))).orders.filled, 1);
});
test('a cancel is late too', async () => {
  const code = `function onTick(ctx) { const o = ctx.accounts.P.openOrders[0]; if (!ctx.state.sent) { ctx.state.sent = true; return { orders: [{ account: 'P', symbol: 'BTC/USDT', side: 'buy', type: 'limit', price: 98.5, amount: 1 }] }; } if (o) return { cancel: [o.id] }; }`;
  const sold = (t: number) => ({ 'x|BTC/USDT': tape(byTime([book(0, 99, 100), ['t', t, null, '1', 98, 1, 's'], ...beats(60)])) });
  assert.equal((await replay(code, sold(1200))).orders.filled, 1, 'filled while the cancel was on its way');
  const later = await replay(code, sold(1300));
  assert.deepEqual([later.orders.filled, later.orders.canceled], [0, 1]);
});
test('orders are refused for the reasons an exchange or the app would give', async () => {
  const run = (o: string, over: Partial<ReplayInput> = {}) => replay(once(`{ account: 'P', symbol: 'BTC/USDT', ${o} }`), { 'x|BTC/USDT': tape([book(0, 99, 100), ...beats(60)]) }, over);
  assert.deepEqual((await run(`side: 'buy', type: 'market', amount: 50`)).rejections, { 'larger than the recorded depth': 1 });
  assert.deepEqual((await run(`side: 'sell', type: 'market', amount: 1`)).rejections, { 'not enough BTC': 1 });
  assert.deepEqual((await run(`side: 'buy', type: 'limit', price: 100, amount: 1, postOnly: true`)).rejections, { 'postOnly, but it would have taken liquidity': 1 });
  assert.match(Object.keys((await run(`side: 'buy', type: 'market', amount: 1`, { accounts: [{ name: 'P', exchange: 'x', maxOrderUsd: 50 }] })).rejections)[0], /limit of \$50/);
  await assert.rejects(run(`side: 'sell', type: 'stop', amount: 1`), /not "stop"/);
  await assert.rejects(run(`side: 'sell', type: 'market', amount: 1, stopPrice: 90`), /"stopPrice"/);
});
test('a stop and target attached to an entry: the first to fire closes it, at what the book holds', async () => {
  const entry = `{ account: 'P', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 1, stopLoss: { triggerPrice: 95 }, takeProfit: { triggerPrice: 110 } }`;
  const path = (rows: any[]) => replay(once(entry), { 'x|BTC/USDT': tape(byTime([book(0, 99, 100), ...rows, ...beats(60)])) });
  // The market jumps over the stop to 90, so it fills at 90 and not at 95. The later rise must not sell again.
  const fell = await path([book(10_000, 90, 91), book(20_000, 120, 121)]);
  near(fell.balances.P.USDT, 10_000 - 100.1 + 90 * 0.999);
  assert.deepEqual([fell.orders.filled, fell.orders.open, fell.balances.P.BTC], [2, 0, undefined]);
  near((await path([book(10_000, 111, 112)])).balances.P.USDT, 10_000 - 100.1 + 111 * 0.999);
  assert.equal((await path([book(10_000, 97, 98)])).orders.open, 1, 'still waiting');
  // Only 1 of the 6 on the bid side is at the best price, so a stop walks the levels, and past them pays 1% more.
  const thin = await path([['s', 10_000, null, null, [[90, 0.5]], [[91, 1]]]]);
  near(thin.balances.P.USDT, 10_000 - 100.1 + (45 + 0.5 * 90 * 0.99) * 0.999);
  assert.ok(thin.warnings.some((w) => /recorded depth/.test(w)));
});
test('trailing stops, triggers, IOC and FOK', async () => {
  const run = (orders: string, rows: any[], over: Partial<ReplayInput> = {}) => replay(once(orders), { 'x|BTC/USDT': tape(byTime([book(0, 99, 100), ...rows, ...beats(60)])) }, { accounts: [{ name: 'P', exchange: 'x', start: { USDT: 10_000, BTC: 1 } }], ...over });
  const o = (rest: string) => `{ account: 'P', symbol: 'BTC/USDT', ${rest} }`;
  const trail = await run(o(`side: 'sell', type: 'market', amount: 1, trailingPercent: 10`), [book(10_000, 199.5, 200.5), book(20_000, 185, 186), book(30_000, 179, 180)]);
  near(trail.balances.P.USDT, 10_000 + 179 * 0.999);
  const breakout = await run(o(`side: 'buy', type: 'market', amount: 1, triggerPrice: 105, triggerDirection: 'above'`), [book(10_000, 105, 106)]);
  near(breakout.balances.P.USDT, 10_000 - 106 * 1.001);
  const limit = await run(o(`side: 'sell', type: 'limit', price: 94, amount: 1, stopLossPrice: 95`), [book(10_000, 90, 91), book(20_000, 95, 96)]);
  near(limit.balances.P.USDT, 10_000 + 94 * 0.9995);
  const ioc = await run(o(`side: 'buy', type: 'limit', price: 100, amount: 3, timeInForce: 'IOC'`), []);
  assert.deepEqual([ioc.balances.P.BTC, ioc.orders.open], [2, 0]);
  const fok = await run(o(`side: 'buy', type: 'limit', price: 100, amount: 3, timeInForce: 'FOK'`), []);
  assert.deepEqual([fok.balances.P.BTC, fok.orders.canceled], [1, 1]);
  assert.deepEqual((await run(o(`side: 'sell', type: 'market', amount: 1, stopLossPrice: 120`), [])).rejections, { 'its trigger price was already passed': 1 });
  await assert.rejects(run(o(`side: 'buy', type: 'market', amount: 1, leverage: 3`), []), /leverage/);
  await assert.rejects(run(o(`side: 'buy', type: 'market', amount: 1, hedged: true`), []), /"hedged"/);
});
test('perpetuals: contract size, profit and funding', async () => {
  const code = `function onTick(ctx) { ctx.state.n = (ctx.state.n || 0) + 1; const o = (side, reduceOnly) => ({ orders: [{ account: 'P', symbol: 'BTC/USDT:USDT', side, type: 'market', amount: 100, reduceOnly }] }); if (ctx.state.n === 1) return o('buy'); if (ctx.state.n === 40) return o('sell', true); }`;
  const deep = (t: number, bid: number) => ['s', t, null, null, [[bid, 1000]], [[bid + 1, 1000]]];
  const r = await replay(code, { 'x|BTC/USDT:USDT': tape(byTime([deep(0, 99), ['f', 1, null, 0.01, T0 + 20_000, 100, 8], ['f', 21_000, null, 0.02, T0 + 9e6, 100, 8], deep(30_000, 110), ...beats(60)]), { symbol: 'BTC/USDT:USDT', market: swap }) });
  // 100 contracts of 0.01 are 1 BTC: bought at 100, sold at 110, one funding payment of 1% of 100.
  near(r.fundingUsd, -1);
  near(r.profitUsd, 10 - 1 - 0.1 - 0.11);
  assert.equal(r.balances.P['BTC/USDT:USDT'], undefined);
});
test('arbitrage: the strategy sees both books in arrival order, and is compared with idle balances', async () => {
  const a = tape([book(0, 99, 100), book(10_000, 109, 110), ...beats(60).slice(1)]);
  const b = tape([book(0, 102, 103), book(10_000, 109, 110), ...beats(60).slice(1)], { exchange: 'y' });
  const code = `function onTick(ctx) { const e = ctx.data.b1.bids[0][0] - ctx.data.b0.asks[0][0]; if (e > 1 && !ctx.state.done) { ctx.state.done = true; return { metrics: { e }, orders: [{ account: 'P', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 1 }, { account: 'Q', symbol: 'BTC/USDT', side: 'sell', type: 'market', amount: 1 }] }; } return { metrics: { e } }; }`;
  const r = await replay(code, { 'x|BTC/USDT': a, 'y|BTC/USDT': b }, { accounts: [{ name: 'P', exchange: 'x', start: { USDT: 1000 } }, { name: 'Q', exchange: 'y', start: { BTC: 1 } }] });
  near(r.profitUsd - r.holdUsd, 2 - 0.1 - 0.102);
  assert.deepEqual([r.metrics.e.max, r.metrics.e.min], [2, -1]);
});
test('a gap pauses the strategy, whether it is written down or just silence', async () => {
  const code = 'function onTick(ctx) { return { metrics: { bid: ctx.data.b0.bids[0][0] } }; }';
  const minutes = (rows: any[]) => replay(code, { 'x|BTC/USDT': tape(rows) }, { accounts: [], to: T0 + 600_000, everySeconds: 10 });
  const marked = await minutes([book(0, 99, 100), ['g', 10_000, 'x'], book(590_000, 50, 51)]);
  assert.ok(marked.skippedPct > 90 && marked.metrics.bid.min === 50);
  const silent = await minutes([book(0, 99, 100), book(590_000, 50, 51)]);
  assert.ok(silent.skippedPct > 80);
  assert.ok(silent.warnings.some((w) => /could not run/.test(w)));
});

// ---- Recording, with a scripted feed ----

function feeds() {
  const on = new Map<string, { value: (v: any) => void; down?: (why: string) => void }>();
  const markets: any = {
    market: async (_: string, symbol: string) => { if (symbol === 'NO/PE') throw new Error('no market "NO/PE"'); return { ...spot, symbol }; },
    exchange: async () => ({ has: { watchTrades: true, fetchTrades: true }, parseTimeframe: () => 60 }),
    listen: (s: FeedSpec, value: any, down: any) => { on.set(s.kind, { value, down }); return () => on.delete(s.kind); },
    history: async () => [],
  };
  const send = (kind: string, v: any) => on.get(kind)?.value(v);
  return { on, markets, send, down: (kind: string) => on.get(kind)!.down!('socket closed'), book: (bid: number, ask: number, more: Partial<Record<'seq', number>> = {}) => send('book', { bids: [[bid, 1], [bid - 1, 2]], asks: [[ask, 1], [ask + 1, 2]], time: 0, ...more }) };
}
const recorders: Recorder[] = [];
after(() => Promise.all(recorders.map((r) => r.close())));
function recorder(dir = temp(), limit = 1e9) {
  const f = feeds();
  const notices: string[] = [];
  const r = new Recorder(new Store(dir), f.markets, { changed: () => {}, notice: (_, title) => notices.push(title), limitBytes: () => limit });
  recorders.push(r);
  const folder = path.join(dir, 'recordings', 'okx', folderOf('BTC/USDT'));
  const rows = () => fs.readdirSync(folder).sort().flatMap((n) => [...parseRows(zlib.gunzipSync(fs.readFileSync(path.join(folder, n))).toString())]);
  return { ...f, r, dir, folder, rows, notices };
}

test('records books and trades in order, marks dropped feeds, and continues after a restart', async () => {
  const t = recorder();
  await t.r.start('okx', 'BTC/USDT');
  await assert.rejects(t.r.start('okx', 'NO/PE'), /no market/);
  t.book(99, 100, { seq: 7 });
  await wait(120);
  t.book(99, 101);
  const trade = { id: '1', time: Date.now(), price: 100, amount: 0.5, side: 'buy' };
  t.send('trades', [{ ...trade, id: '0', time: Date.now() - 60_000 }, trade]);
  t.send('trades', [trade]);
  t.book(105, 100); // crossed: the feed is broken
  t.book(98, 100);
  await wait(120);
  t.down('book');
  await t.r.stop('okx', 'BTC/USDT');
  const kinds = (rows: Row[]) => rows.map((r) => r[0]).join('');
  let rows = t.rows();
  assert.equal(kinds(rows), 'sdtgsg');
  assert.deepEqual(rows[0].slice(2), [null, 7, [[99, 1], [98, 2]], [[100, 1], [101, 2]]]);
  assert.deepEqual(rows[1].slice(4), [[], [[101, 1], [102, 2], [100, 0]]]);
  assert.deepEqual(rows[2].slice(3), ['1', 100, 0.5, 'b'], 'old and repeated trades are left out');
  assert.ok(rows.every((r, i) => !i || r[1] >= rows[i - 1][1]));
  // A crash cut the last write short.
  const file = path.join(t.folder, fs.readdirSync(t.folder)[0]);
  fs.appendFileSync(file, zlib.gzipSync('["h",1]\n["t",1,2,3,4').subarray(0, -9));
  await t.r.start('okx', 'BTC/USDT');
  t.book(97, 100);
  await wait(120);
  await t.r.close();
  rows = t.rows();
  assert.equal(kinds(rows).slice(0, 6), 'sdtgsg');
  assert.equal(kinds(rows).slice(-3), 'gsg');
  const again = recorder(t.dir);
  await wait(50);
  assert.deepEqual(again.r.views().map((v) => [v.symbol, v.on]), [['BTC/USDT', true]], 'recording resumes by itself');
});
test('recording stops at the storage limit and deletes nothing', async () => {
  const t = recorder(temp(), 50);
  await t.r.start('okx', 'BTC/USDT');
  t.book(99, 100);
  await wait(120);
  await t.r.stop('okx', 'BTC/USDT');
  await assert.rejects(t.r.start('okx', 'BTC/USDT'), /storage limit/);
  assert.equal(fs.readdirSync(t.folder).length, 1);
});

test('the newest data is held back, a final test uses it once, and every try is counted', async () => {
  const dir = temp();
  const folder = path.join(dir, 'recordings', 'x', folderOf('BTC/USDT'));
  fs.mkdirSync(folder, { recursive: true });
  const extend = (minutes: number) => { tape(byTime([book(0, 99, 100), ...Array.from({ length: minutes * 2 }, (_, i) => book((i + 1) * 30_000, 99 + (i % 2), 100 + (i % 2)))]), {}, folder); };
  extend(100);
  const engine = new Engine(dir, {}, path.join(import.meta.dirname, '../playbooks'), () => {});
  after(() => engine.close());
  const f = feeds();
  Object.assign(engine.markets, { market: f.markets.market, exchange: f.markets.exchange, read: async () => ({ bids: [[99, 1]], asks: [[100, 1]] }) });
  const s = await engine.strategies.save({ deskId: 'd', name: 's', description: '', inputs: [{ id: 'b', kind: 'book', exchange: 'x', symbol: 'BTC/USDT' }], accounts: [], everySeconds: 5, params: {}, code: 'function onTick(ctx) { return { metrics: { now: ctx.now } }; }' });
  const seen = async (o = {}) => { const r = await engine.strategies.replay(s.id, o); return { ...r, lastMinute: (r.metrics.now.max - T0) / 60_000, firstMinute: (r.metrics.now.min - T0) / 60_000 }; };
  const first = await seen();
  assert.ok(first.lastMinute <= 70 && first.lastMinute > 69 && !first.final);
  assert.equal((await seen({ params: { x: 1 } })).tries, 2);
  const final = await seen({ final: true });
  assert.ok(final.final && final.firstMinute >= 70 && final.lastMinute > 99);
  assert.equal(final.tries, 2);
  await assert.rejects(seen({ final: true }), /no backtest has seen/);
  assert.equal(Math.round((await seen()).lastMinute), 100, 'used data becomes development data');
  extend(120);
  const next = await seen({ final: true });
  assert.ok(next.firstMinute >= 100, 'only what was recorded since');
  assert.equal(engine.snapshot().strategies[0].replay!.final, true);
});
