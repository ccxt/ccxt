import { compare } from '../src/engine/compare';
import { lookProblems, type Look } from '../src/shared/look';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { walkBook } from '../src/engine/brokers';
import { checkedLimits, Engine, LIVE_LIMITS } from '../src/engine/engine';
import { Markets, type Candle } from '../src/engine/markets';
import { Mcp } from '../src/engine/mcp';
import { parseFeed } from '../src/engine/news';
import { checkLimits, symbolAllowed, type Origin } from '../src/engine/orders';
import { Sandbox } from '../src/engine/sandbox';
import { readFeed } from '../src/shared/feed';
import { fired, waitsOf } from '../src/engine/triggers';
import { describeOrder, readIntent } from '../src/shared/order';
import { checkShape } from '../src/engine/orders';
import { runBacktest } from '../src/engine/strategies';
import { makeProvider } from '../src/engine/agent/providers';
import type { Limits, OrderIntent } from '../src/shared/types';
import { mockModel, type Step } from './mock-model';

globalThis.fetch = new Proxy(globalThis.fetch, { apply: (f, self, args) => (String(args[0]?.url ?? args[0]).includes('127.0.0.1') ? Reflect.apply(f, self, args) : Promise.reject(new Error('offline test'))) });

const limits: Limits = { mode: 'auto', maxOrderUsd: 100, maxDailyUsd: 250, maxDailyLossUsd: 50, maxOrdersPerMinute: 5, maxLeverage: 3, allowedSymbols: [] };
const order = { symbol: 'BTC/USDT', valueUsd: 80, estimate: 100, reducing: false };
const calm = { todayUsd: 0, lossUsd: 0, lastMinute: 0 };

test('limits refuse what they should and name the limit', () => {
  checkLimits(limits, order, calm);
  assert.throws(() => checkLimits(limits, { ...order, valueUsd: 101 }, calm), /\$100\.00 per order/);
  assert.throws(() => checkLimits(limits, order, { ...calm, todayUsd: 200 }), /daily limit/);
  assert.throws(() => checkLimits(limits, order, { ...calm, lossUsd: 50 }), /down \$50/);
  assert.throws(() => checkLimits(limits, order, { ...calm, lastMinute: 5 }), /orders a minute/);
  assert.throws(() => checkLimits({ ...limits, allowedSymbols: ['ETH/*'] }, order, calm), /allowed markets/);
  assert.throws(() => checkLimits(limits, { ...order, valueUsd: NaN }, calm), /worked out/);
  checkLimits(limits, { ...order, reducing: true }, { ...calm, todayUsd: 250, lossUsd: 99 }); // leaving a position stays possible
});
test('market patterns', () => {
  const ok = (p: string, s: string) => symbolAllowed({ ...limits, allowedSymbols: [p] }, s);
  assert.ok(ok('ETH/*', 'ETH/USDT:USDT') && ok('*/USDT', 'SOL/USDT') && ok('BTC/USDT', 'BTC/USDT'));
  assert.ok(!ok('BTC/USDT', 'BTC/USDT:USDT') && !ok('*/USDT', 'SOL/USDC') && !ok('ETH/*', 'ETHW/USDT'));
});
test('limits from the interface are validated', () => {
  assert.throws(() => checkedLimits({ ...limits, maxOrderUsd: 'abc' }), /Largest order/);
  assert.throws(() => checkedLimits({ ...limits, maxDailyUsd: -1 }), /Daily total/);
  assert.equal(checkedLimits({ ...limits, mode: 'anything' }).mode, 'ask');
});
test('a size is priced through the book', () => {
  const asks: [number, number][] = [[100, 1], [101, 1], [110, 5]];
  assert.deepEqual(walkBook(asks, 2), { filled: 2, average: 100.5 });
  assert.deepEqual(walkBook(asks, 5, 101), { filled: 2, average: 100.5 });
  assert.equal(walkBook([[99, 1], [98, 1]], 2, 98.5, 'sell').filled, 1);
});
test('names that are both an exchange and a prediction market', () => {
  assert.ok(Markets.isPrediction('polymarket') && Markets.isPrediction('kalshi') && Markets.isPrediction('binance-prediction'));
  assert.ok(!Markets.isPrediction('binance') && !Markets.isPrediction('hyperliquid') && !Markets.isPrediction('okx'));
  const { crypto, prediction } = Markets.ids();
  for (const id of [...crypto, ...prediction]) assert.ok(Markets.exists(id), id);
});

test('strategy code cannot reach the computer, hang or eat memory', async () => {
  const run = async (code: string) => { const box = await Sandbox.create(code, 200); try { return box.tick({ now: 1, params: {}, data: {}, accounts: {} }); } finally { box.dispose(); } };
  const seen = await run(`function onTick() { return { metrics: { a: [typeof process, typeof require, typeof fetch, typeof setTimeout, typeof WebSocket].join() } }; }`);
  assert.equal(seen.metrics.a, Array(5).fill('undefined').join());
  await assert.rejects(run('function onTick() { while (true); }'), /stopped/);
  await assert.rejects(run('function onTick() { const a = []; for (;;) a.push(new Array(100000).fill(1)); }'));
  await assert.rejects(run('function onTick() {\n  const x = null;\n  return x.y;\n}'), /line 3/);
  await assert.rejects(run('const nothing = 1;'), /onTick/);
  await assert.rejects(run('import fs from "fs"; function onTick() {}'));
});
test('strategy state survives between ticks', async () => {
  const box = await Sandbox.create('function onTick(ctx) { ctx.state.n = (ctx.state.n || 0) + 1; return { metrics: { n: ctx.state.n } }; }');
  box.setState({ n: 4 });
  box.tick({ data: {} });
  assert.equal(box.tick({ data: {} }).metrics.n, 6);
  box.dispose();
});

const HOUR = 3_600_000;
const candles = (prices: number[]): Candle[] => prices.map((p, i) => [Date.now() - (prices.length - i + 1) * HOUR, p, p * 1.001, p * 0.999, prices[i + 1] ?? p, 1]);
const backtest = (code: string, rows: Candle[], fee = 0) => runBacktest({
  code, inputs: [{ id: 'c', kind: 'candles', exchange: 'x', symbol: 'A/USDT', timeframe: '1h' }], driver: 'c', series: new Map([['c', rows]]), params: {}, timeframe: '1h', stepMs: () => HOUR,
  fees: new Map([['x|A/USDT', fee]]), slippageBps: 0, accounts: [{ name: 'P', exchange: 'x' }],
});
test('a backtest never shows the future or fills at the price that triggered', async () => {
  // Every other candle jumps 10%. Seeing a jump in advance would double the money many times over; reacting to it cannot.
  const rows = candles(Array.from({ length: 60 }, (_, i) => (i % 2 ? 110 : 100)));
  const code = `function onTick(ctx) { const c = ctx.data.c, last = c[c.length - 1], held = ctx.accounts.P.balances.A?.free ?? 0;
    if (last.time + ${HOUR} > ctx.now) throw new Error('saw an open candle');
    if (last.close > last.open && !held) return { orders: [{ account: 'P', symbol: 'A/USDT', side: 'buy', type: 'market', amount: 50 }] };
    if (last.close < last.open && held) return { orders: [{ account: 'P', symbol: 'A/USDT', side: 'sell', type: 'market', amount: held }] }; }`;
  const r = await backtest(code, rows);
  assert.ok(r.full.trades > 20);
  assert.ok(r.full.returnPct < 0, `buying after a rise that reverses must lose, got ${r.full.returnPct}`);
  assert.equal(r.full.winRatePct, 0);
});
test('a backtest of plain holding matches the market, less the fee', async () => {
  const rows = candles(Array.from({ length: 100 }, (_, i) => 100 + i));
  const r = await backtest(`function onTick(ctx) { if (ctx.accounts.P.balances.A || ctx.state.done) return; ctx.state.done = true; return { orders: [{ account: 'P', symbol: 'A/USDT', side: 'buy', type: 'market', amount: 10 }] }; }`, rows, 0.001);
  // Buys 10 at the second candle's open (101), ends at 199: +980 on 10,000, less a 1.01 fee.
  assert.ok(Math.abs(r.full.returnPct - (980 - 1.01) / 100) < 1e-6, String(r.full.returnPct));
});

test('a trailing stop follows the price up, not down, and fires on the turn', () => {
  const [w] = waitsOf({ account: '', symbol: 'A/B', side: 'sell', type: 'market', amount: 1, trailingPercent: 10 }, 100);
  assert.equal(fired([w], 95, 95), undefined);
  assert.equal(fired([w], 200, 200), undefined);
  assert.equal(fired([w], 185, 185), undefined);
  assert.ok(fired([w], 180, 180));
  const [late] = waitsOf({ account: '', symbol: 'A/B', side: 'buy', type: 'market', amount: 1, trailingAmount: 5, trailingTriggerPrice: 90 }, 100);
  assert.equal(fired([late], 110, 110), undefined); // not started yet
  assert.equal(fired([late], 88, 88), undefined);
  assert.ok(fired([late], 93, 93));
});
test('when one candle touches both the stop and the target, the stop counts', async () => {
  const at = (i: number) => Date.now() - (60 - i) * HOUR;
  const rows: Candle[] = Array.from({ length: 58 }, (_, i) => [at(i), 100, 100.5, 99.5, 100, 1]);
  rows[20] = [at(20), 100, 120, 80, 100, 1];
  const entry = (more: string) => `function onTick(ctx) { if (ctx.state.done) return; ctx.state.done = true; return { orders: [{ account: 'P', symbol: 'A/USDT', side: 'buy', type: 'market', amount: 10, ${more} }] }; }`;
  const both = await backtest(entry('stopLoss: { triggerPrice: 90 }, takeProfit: { triggerPrice: 110 }'), rows);
  assert.equal(both.full.trades, 1);
  assert.ok(Math.abs(both.full.returnPct + 1) < 1e-9, String(both.full.returnPct)); // 10 coins sold at 90
  const target = await backtest(entry('takeProfit: { triggerPrice: 110 }'), rows);
  assert.ok(Math.abs(target.full.returnPct - 1) < 1e-9, String(target.full.returnPct));
});

const support = { market: 'swap' as const, known: true, trigger: true, stopLoss: true, takeProfit: true, both: false, attached: false, trailing: false, iceberg: false, timeInForce: ['IOC'], leverage: true, marginMode: true };
test('order types a market does not take are refused with what it does take', () => {
  const o = (more: Partial<OrderIntent>): OrderIntent => ({ account: 'a', symbol: 'BTC/USDT:USDT', side: 'buy', type: 'market', amount: 1, ...more });
  checkShape(o({ triggerPrice: 5, leverage: 3, timeInForce: 'IOC' }), support, 3);
  assert.throws(() => checkShape(o({ trailingPercent: 1 }), support, 3), /does not take trailing stops.*trigger orders/);
  assert.throws(() => checkShape(o({ stopLoss: { triggerPrice: 1 } }), support, 3), /once it has filled/);
  assert.throws(() => checkShape(o({ stopLossPrice: 1, takeProfitPrice: 3 }), support, 3), /two orders/);
  assert.throws(() => checkShape(o({ timeInForce: 'FOK' }), support, 3), /does not take FOK/);
  assert.throws(() => checkShape(o({ leverage: 4 }), support, 3), /up to 3x/);
  assert.throws(() => checkShape(o({ triggerPrice: 5, stopLossPrice: 4 }), support, 3), /one thing/);
  for (const key of ['sz', 'instId', 'quoteOrderQty', 'symbol', 'order_qty', 'lever', 'subAccount']) assert.throws(() => checkShape(o({ exchangeParams: { [key]: 1 } }), support, 3), /cannot set/, key);
  checkShape(o({ exchangeParams: { ordType: 'twap' } }), support, 3);
  assert.throws(() => checkShape(o({ exchangeParams: { orders: { sz: 9 } as any } }), support, 3), /must be text/);
});
test('an approval names every condition of an order, and unknown fields are dropped', () => {
  const o = readIntent({ account: 'a', symbol: 'BTC/USDT:USDT', side: 'sell', type: 'limit', amount: 2, price: 90, triggerPrice: 95, triggerDirection: 'below', stopLoss: { triggerPrice: 99 }, takeProfit: { triggerPrice: 80, price: 79 }, leverage: 5, marginMode: 'isolated', timeInForce: 'IOC', exchangeParams: { x: 1 }, withdraw: true });
  assert.ok(!('withdraw' in o));
  const text = describeOrder(o);
  for (const part of ['sell 2 BTC/USDT:USDT at 90', 'below 95', 'stop loss at 99', 'take profit at 80 (limit 79)', '5x leverage', 'isolated margin', 'fill now', '"x":1']) assert.ok(text.includes(part), `${part} is missing from: ${text}`);
  assert.throws(() => readIntent({ side: 'hold' }), /side must be/);
});

test('feeds', () => {
  const [a, ...rest] = parseFeed('Feed', `<rss><item><title><![CDATA[BTC &amp; <b>ETH</b> up]]></title><link>https://a.b/c</link><description>x</description><pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate></item><item><title>bad</title><link>javascript:alert(1)</link></item></rss>`);
  assert.equal(a.title, 'BTC & ETH up');
  assert.equal(rest.length, 0);
});

// ---- The whole engine, with a fake market and a fake exchange behind a "live" account ----

const engines: Engine[] = [];
const servers: { close(): void }[] = [];
after(async () => {
  await Promise.all(engines.map((e) => e.close()));
  servers.forEach((s) => s.close());
  setTimeout(() => process.exit(), 200).unref();
});

function setup(live: Partial<Limits> = {}, env: 'live' | 'paper' = 'live') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-'));
  const events: [string, any][] = [];
  const engine = new Engine(dir, {}, path.join(import.meta.dirname, '../playbooks'), (e, p) => events.push([e, p]));
  engines.push(engine);
  let price = 100;
  Object.assign(engine.markets, {
    market: async (_: string, symbol: string) => ({ symbol, base: symbol.split('/')[0], quote: 'USDT', taker: 0.001, maker: 0.001, limits: { amount: { min: 0.001 } } }),
    read: async () => ({ bids: [[price * 0.999, 1000]], asks: [[price, 1000]], time: Date.now() }),
    age: () => 0,
    usd: async (_: string, asset: string) => (asset === 'USDT' ? 1 : price),
  });
  const placed: OrderIntent[] = [];
  const broker = {
    fail: undefined as Error | undefined, usdt: 1000,
    place: async (o: OrderIntent) => { placed.push(o); if (broker.fail) throw broker.fail; return { exchangeId: `x${placed.length}`, status: 'filled' as const, filled: o.amount, average: price, feeUsd: 0 }; },
    cancel: async () => {}, status: async () => ({ exchangeId: '', status: 'filled' as const, filled: 0, feeUsd: 0 }),
    state: async () => ({ balances: [{ asset: 'USDT', total: broker.usdt, free: broker.usdt }], positions: [], open: [] }), close: async () => {},
  };
  const config = { id: 'live', name: 'Real', exchange: 'okx', env, limits: { ...LIVE_LIMITS, ...live } };
  engine.settings.accounts.push(config);
  engine.orders.accounts.set('live', { config, broker, refreshed: 0 });
  const ask = async () => { for (let i = 0; i < 100; i++) { const a = engine.snapshot().approvals[0]; if (a) return a; await new Promise((r) => setTimeout(r, 10)); } throw new Error('no approval was requested'); };
  const buy = (amount: number, origin: Partial<Origin> = {}) => engine.orders.submit([{ account: 'Real', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount }], { kind: 'agent', label: 'AI', ...origin });
  return { engine, events, placed, broker, ask, buy, dir, ready: engine.orders.refresh('live'), move: (p: number) => (price = p) };
}

test('a real account asks, and a no means nothing is sent', async () => {
  const t = setup();
  await t.ready;
  const no = t.buy(0.2);
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: false });
  await assert.rejects(no, /did not approve/);
  assert.equal(t.placed.length, 0);
  const yes = t.buy(0.2);
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: true });
  assert.equal((await yes)[0].status, 'filled');
  assert.equal(t.placed.length, 1);
});
test('a paper account set to ask also asks, for the AI and for strategies', async () => {
  const t = setup({}, 'paper');
  await t.ready;
  for (const kind of ['agent', 'strategy'] as const) {
    const no = t.buy(0.2, { kind });
    t.engine.rpc.decide({ id: (await t.ask()).id, ok: false });
    await assert.rejects(no, /did not approve/);
  }
  assert.equal(t.placed.length, 0);
  await t.buy(0.2, { kind: 'user' });
  t.engine.settings.accounts.find((a) => a.id === 'live')!.limits.mode = 'auto';
  await t.buy(0.05, { tainted: true });
  assert.equal(t.placed.length, 2, 'by hand and on automatic nothing asks');
});
test('the price is checked again after approval', async () => {
  const t = setup();
  await t.ready;
  const o = t.buy(0.2);
  const a = await t.ask();
  t.move(200);
  t.engine.rpc.decide({ id: a.id, ok: true });
  await assert.rejects(o, /per order/);
  assert.equal(t.placed.length, 0);
});
test('orders sent at the same moment cannot break a limit together', async () => {
  const t = setup({ mode: 'auto', maxDailyUsd: 50 });
  await t.ready;
  const results = await Promise.allSettled([t.buy(0.2), t.buy(0.2), t.buy(0.2)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
  assert.equal(t.placed.length, 2);
  await assert.rejects(t.engine.orders.submit(Array(3).fill({ account: 'Real', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 0.09 }), { kind: 'strategy', label: 's' }), /daily limit/);
  assert.equal(t.placed.length, 2, 'a set is refused whole, before any leg is sent');
});
test('once the AI has read outside text, automatic mode still asks for real money', async () => {
  const t = setup({ mode: 'auto' });
  await t.ready;
  await t.buy(0.1);
  const o = t.buy(0.1, { tainted: true });
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: false });
  await assert.rejects(o, /did not approve/);
  assert.equal(t.placed.length, 1);
});
test('a lost connection is reported as unknown, never retried, and still counts', async () => {
  const t = setup({ mode: 'auto', maxDailyUsd: 30 });
  await t.ready;
  class RequestTimeout extends Error {}
  t.broker.fail = new RequestTimeout('slow');
  const [r] = await t.buy(0.2);
  assert.match(r.error!, /^Outcome unknown/);
  assert.equal(t.placed.length, 1);
  assert.ok(t.events.some(([e, p]) => e === 'notice' && p.level === 'critical'));
  await assert.rejects(t.buy(0.2), /daily limit/);
});
test('the daily loss stop', async () => {
  const t = setup({ mode: 'auto', maxDailyLossUsd: 25 });
  await t.ready;
  t.broker.usdt = 970;
  await t.engine.orders.refresh('live');
  await assert.rejects(t.buy(0.1), /down \$30\.00 today/);
});
test('an account that never answered cannot trade', async () => {
  const t = setup({ mode: 'auto' });
  t.broker.state = async () => { throw new Error('bad key'); };
  t.engine.orders.accounts.get('live')!.view = undefined;
  await t.ready;
  t.engine.orders.accounts.get('live')!.view = undefined;
  await assert.rejects(t.buy(0.1), /has not reported a balance/);
});
test('halt declines what is waiting and only the user can resume', async () => {
  const t = setup();
  await t.ready;
  const o = t.buy(0.1);
  await t.ask();
  await t.engine.rpc.halt({});
  await assert.rejects(o, /did not approve/);
  await assert.rejects(t.buy(0.1), /Trading is halted/);
  const names: string[] = (t.engine as any).tools.defs.map((d: any) => d.name);
  assert.ok(names.includes('trading_halt') && !names.some((n) => n !== 'limits_open' && /resume|limit|setting|account_save|withdraw|transfer/.test(n)), names.join());
  t.engine.rpc.resume({});
  const again = t.buy(0.1);
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: true });
  assert.equal((await again)[0].status, 'filled');
});
test('a panel has no way to change limits, resume or answer an approval', async () => {
  const t = setup();
  for (const m of ['decide', 'resume', 'saveAccount', 'snapshot', 'chat', 'strategyStart']) await assert.rejects(t.engine.panel('d', m, {}), /cannot call/);
});

async function chat(steps: Step[], live: Partial<Limits> = {}, prepare?: (engine: Engine) => void) {
  const t = setup(live);
  prepare?.(t.engine);
  await t.ready;
  const mock = await mockModel({ go: steps });
  servers.push(mock);
  t.engine.rpc.saveProvider({ provider: { id: 'm', name: 'm', kind: 'openai', baseUrl: mock.url, model: 'scripted' }, secrets: { apiKey: 'sk-hidden' } });
  const desk = () => t.engine.snapshot().desks[0];
  t.engine.rpc.chat({ deskId: desk().id, text: 'go' });
  const idle = async () => { for (let i = 0; i < 500; i++) { await new Promise((r) => setTimeout(r, 10)); if (!['working', 'blocked'].includes(desk().state)) return; } throw new Error('the agent did not finish'); };
  return { ...t, mock, desk, idle };
}
const buyStep: Step = { calls: [{ name: 'order_place', args: { orders: [{ account: 'Real', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 0.1, reason: 'x' }] } }] };

test('the agent loop: tools, bad arguments, unknown tools', async () => {
  const t = await chat([{ calls: [{ name: 'portfolio', args: {} }, { name: 'layout_set', args: { mode: 'sideways' } }, { name: 'no_such_tool', args: {} }] }, { calls: [{ name: 'layout_set', args: { mode: 'replace', widgets: [{ kind: 'orders', x: 0, y: 0, w: 6, h: 6 }] } }] }, { text: 'Built.' }]);
  await t.idle();
  assert.equal(t.desk().chat.at(-1)!.text, 'Built.');
  assert.equal(t.desk().widgets.length, 1);
  const results = t.mock.requests[1].messages.filter((m: any) => m.role === 'tool').map((m: any) => m.content);
  assert.match(results[0], /Paper OKX/);
  assert.match(results[1], /Wrong arguments: mode/);
  assert.match(results[2], /no tool called/);
  assert.ok(!JSON.stringify(t.mock.requests).includes('sk-hidden') || t.mock.requests.every((r) => !JSON.stringify(r.messages).includes('sk-hidden')), 'the model never sees a key');
});
test('the AI draws on a chart, a new layout keeps the drawings, and the user can clear them', async () => {
  const level = { kind: 'level', price: 100, label: 'Support', tone: 'up' };
  const draw = (mode: string, drawings: any[]) => ({ name: 'chart_draw', args: { exchange: 'okx', symbol: 'BTC/USDT', mode, drawings } });
  const t = await chat([{ calls: [draw('replace', [level]), draw('add', [{ kind: 'zone', price: 90 }]), draw('add', [{ kind: 'trend', time: 1, price: 90, time2: 2, price2: 95 }])] }, { calls: [{ name: 'layout_set', args: { mode: 'replace', widgets: [] } }] }, { text: 'Drawn.' }]);
  await t.idle();
  assert.deepEqual(t.desk().drawings?.['okx|BTC/USDT'].map((d) => d.kind), ['level', 'trend']);
  assert.match(JSON.stringify(t.mock.requests[1].messages), /A zone needs price2/);
  t.engine.rpc.clearDrawings({ deskId: t.desk().id, exchange: 'okx', symbol: 'BTC/USDT' });
  assert.deepEqual(t.desk().drawings, {});
});
test('a window written wrong is refused with an example, and the AI hears how much of the screen it fills', async () => {
  const set = (...widgets: object[]) => ({ name: 'layout_set', args: { mode: 'replace', widgets: widgets.map((w) => ({ x: 0, y: 0, w: 6, h: 9, ...w })) } });
  const t = await chat([
    { calls: [set({ kind: 'chart', exchange: 'okx', symbol: 'BTC/USDT' }), set({ kind: 'watchlist', props: { markets: [] } }), set({ kind: 'panel' }), set({ kind: 'panel', props: { id: 'made-up' } }), { name: 'panel_save', args: { id: 'made-up', title: 'Mine', html: '<p>x</p>' } }] },
    { calls: [{ name: 'panel_save', args: { title: 'Mine', html: '<p>x</p>' } }] },
    { calls: [set({ kind: 'panel', props: { id: 'mine' } }), set({ kind: 'panel', props: { id: 'made-up' } }), set({ kind: 'orders', h: 24 })] },
    { text: 'Ok.' },
  ], {}, (e) => void e.rpc.screen({ rows: 22 }));
  await t.idle();
  const said = t.mock.requests.at(-1).messages.filter((m: any) => m.role === 'tool').map((m: any) => m.content);
  assert.match(said[0], /chart window has no "exchange" and no "symbol".*inside "props", like this: \{"kind":"chart","props":\{"exchange":"okx"/);
  assert.match(said[1], /no "markets"/);
  assert.match(said[2], /panel window has no "id"/);
  assert.match(said[3], /no panel "made-up".*None is saved yet/);
  assert.match(said[4], /Leave out the id/);
  assert.match(said[6], /take 9 rows and 22 fit .* lowest 13 are empty/);
  assert.match(said[7], /There are: mine\./);
  assert.match(said[8], /take 24 rows and 22 fit .*scrolling/);
  assert.match(JSON.stringify(t.mock.requests[0].messages), /rowsOnScreen\W+22/);
});
test('the AI looks at the screen: words for every model, a picture for those that see, and headlines count as outside text', async () => {
  const look: Step = { calls: [{ name: 'screen_look', args: {} }] };
  const t = await chat([{ calls: [{ name: 'layout_set', args: { mode: 'replace', widgets: [{ kind: 'news', x: 0, y: 0, w: 6, h: 6 }] } }] }, look, look, { text: 'Checked.' }]);
  const answered = new Set<string>();
  const window = setInterval(() => {
    for (const [, p] of t.events.filter(([e, p]) => e === 'look' && !answered.has(p.id))) {
      answered.add(p.id);
      const windows = [{ id: t.desk().widgets[0].id, kind: 'news', title: 'News', height: 200, onScreen: 'all', problems: ['it is blank'] }];
      t.engine.rpc.looked({ id: p.id, seen: answered.size === 1 ? { rows: 22, windows, picture: 'AAAA' } : { hidden: 'The user has another workspace on the screen now.' } });
    }
  }, 5);
  await t.idle();
  clearInterval(window);
  assert.equal(t.desk().chat.at(-1)!.text, 'Checked.');
  const [first, second] = [t.mock.requests[2], t.mock.requests[3]].map((r) => r.messages);
  assert.match(first.at(-2).content, /it is blank/);
  assert.equal(first.at(-1).content[1].image_url.url, 'data:image/jpeg;base64,AAAA');
  assert.match(second.at(-1).content, /another workspace/);
  assert.equal((t.engine as any).agent(t.desk().id).outside, true);
});
const KEY = { exchange: 'okx', symbol: 'BTC/USDT' };
const mine = (deskId: string, id: string, more: object) => ({ deskId, ...KEY, drawing: { id, kind: 'level', price: 100, ...more } });
test('the AI sees what the user drew and did, and clearing its own drawings leaves theirs', async () => {
  const t = await chat([{ calls: [{ name: 'chart_draw', args: { ...KEY, mode: 'replace', drawings: [{ kind: 'level', price: 90 }] } }] }, { calls: [{ name: 'chart_draw', args: { ...KEY, mode: 'replace', drawings: [{ id: 'draw_mine1', kind: 'level', price: 101 }] } }] }, { text: 'Ok.' }]);
  await t.idle();
  const id = t.desk().id;
  t.engine.rpc.clearDrawings({ deskId: id, ...KEY });
  t.engine.rpc.saveDrawing(mine(id, 'draw_mine1', { label: 'My floor' }));
  t.engine.rpc.chat({ deskId: id, text: 'go' });
  await t.idle();
  assert.deepEqual(t.desk().drawings?.['okx|BTC/USDT'].map((d) => [d.id, d.by, d.price]), [['draw_mine1', 'user', 101]]);
  const state = JSON.stringify(t.mock.requests[t.mock.requests.length - 1].messages);
  assert.match(state, /drew level .{1,4}My floor.{1,4} at 100 \(id draw_mine1\)/);
  assert.throws(() => t.engine.rpc.saveDrawing(mine(id, 'draw_mine2', { price: -1 })), /needs a price/);
  assert.throws(() => t.engine.rpc.saveDrawing(mine(id, '__proto__', {})), /Bad drawing id/);
});
test('an alert on a drawing follows the line when it is moved, fires once, and goes away with the drawing', async () => {
  const t = setup();
  const tick: ((v: any) => void)[] = [];
  t.engine.markets.listen = ((_: any, f: any) => { tick.push(f); return () => {}; }) as any;
  const id = t.engine.snapshot().desks[0].id;
  const said = () => t.events.filter(([e]) => e === 'notice').map(([, n]) => n.text);
  const price = (last: number) => tick.forEach((f) => f({ last }));
  t.engine.rpc.saveDrawing(mine(id, 'draw_line', {}));
  await t.engine.rpc.chartAlert({ deskId: id, ...KEY, drawing: 'draw_line' });
  price(105);
  t.engine.rpc.saveDrawing(mine(id, 'draw_line', { price: 110 }));
  price(106);
  price(108);
  assert.deepEqual(said(), [], 'moving the line past the price is not a cross');
  price(111);
  price(105);
  assert.equal(said().length, 1);
  assert.match(said()[0], /went up through the level at 110/);
  assert.equal(t.engine.snapshot().watches.length, 0);
  const watch: any = await t.engine.rpc.chartAlert({ deskId: id, ...KEY, drawing: 'draw_line', prompt: 'buy $20' });
  assert.deepEqual([watch.action, watch.prompt], ['wake', "In the user's words: buy $20"]);
  t.engine.rpc.removeDrawing({ deskId: id, ...KEY, id: 'draw_line' });
  assert.equal(t.engine.snapshot().watches.length, 0);
});
test('the AI works a chart: settings, a stretch of time, and reading it as the user sees it', async () => {
  const at = Date.now() - 100 * 900_000;
  const t = await chat([
    { calls: [{ name: 'layout_set', args: { mode: 'replace', widgets: [{ kind: 'chart', props: { ...KEY, timeframe: '15m' }, x: 0, y: 0, w: 6, h: 9 }] } }] },
    { calls: [{ name: 'chart_set', args: { ...KEY, scale: 'log', indicators: [{ kind: 'sma', period: 5 }], from: 1000, to: 2000 } }, { name: 'chart_set', args: { ...KEY, timeframe: '7m' } }] },
    { calls: [{ name: 'chart_read', args: KEY }] },
    { calls: [{ name: 'layout_set', args: { mode: 'replace', widgets: [{ kind: 'chart', props: { ...KEY, timeframe: '1h' }, x: 0, y: 0, w: 12, h: 9 }] } }] },
    { text: 'Ok.' },
  ], {}, (engine) => {
    engine.markets.timeframes = async () => ['15m', '1h'];
    engine.markets.read = async () => Array.from({ length: 100 }, (_, i) => [at + i * 900_000, 50, 51, 49, 50, 1]);
  });
  await t.idle();
  const all = JSON.stringify(t.mock.requests.at(-1).messages);
  assert.match(all, /okx has no 7m candles/);
  assert.match(all, /SMA 5.{1,12}average.{1,6}\[50,50,50\]/);
  const [w] = t.desk().widgets;
  assert.deepEqual([w.props.timeframe, w.props.scale, w.props.indicators.length], ['1h', 'log', 1], 'a new layout keeps the settings of a chart that stays');
});
test('reading the news in one message makes a later message ask before real money moves', async () => {
  const t = await chat([{ calls: [{ name: 'news_search', args: {} }] }, { text: 'Read it.' }], { mode: 'auto' });
  await t.idle();
  const second = await mockModel({ now: [buyStep, { text: 'Declined, understood.' }] });
  servers.push(second);
  t.engine.rpc.saveProvider({ provider: { id: 'm', name: 'm', kind: 'openai', baseUrl: second.url, model: 'scripted' } });
  t.engine.rpc.chat({ deskId: t.desk().id, text: 'now' });
  const a = await t.ask();
  assert.equal(t.desk().state, 'blocked');
  t.engine.rpc.decide({ id: a.id, ok: false });
  await t.idle();
  assert.equal(t.placed.length, 0);
});
test('the AI cannot wake itself more often than the user allows', async () => {
  const t = setup();
  t.engine.rpc.saveWakes({ value: 2 });
  const id = t.engine.snapshot().desks[0].id;
  for (let i = 0; i < 4; i++) (t.engine as any).wake(id, `event ${i}`, false);
  assert.equal(t.events.filter(([e, p]) => e === 'notice' && p.title === 'The AI was not woken').length, 2);
});

test('Anthropic: request shape, tool call and thinking kept for the next turn', async () => {
  const bodies: any[] = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    bodies.push({ ...JSON.parse(raw), key: req.headers.authorization });
    res.setHeader('content-type', 'text/event-stream');
    const send = (type: string, d: any) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    send('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1, cache_read_input_tokens: 90 } } });
    send('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } });
    send('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'sig' } });
    send('content_block_stop', { index: 0 });
    send('content_block_start', { index: 1, content_block: { type: 'tool_use', id: 't1', name: 'portfolio', input: {} } });
    send('content_block_delta', { index: 1, delta: { type: 'input_json_delta', partial_json: '{"a":' } });
    send('content_block_delta', { index: 1, delta: { type: 'input_json_delta', partial_json: '1}' } });
    send('content_block_stop', { index: 1 });
    send('message_delta', { delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 9 } });
    send('message_stop', {});
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  const p = makeProvider({ id: 'a', name: 'a', kind: 'anthropic', model: 'claude-opus-5-6', baseUrl: `http://127.0.0.1:${(server.address() as any).port}` }, 'key');
  const base = { system: 's', tools: [{ name: 'portfolio', description: 'd', schema: { type: 'object' } }], signal: new AbortController().signal, onText: () => {} };
  const first = await p.run({ ...base, messages: [{ role: 'user', text: 'hi' }] });
  assert.deepEqual(first.message.calls, [{ id: 't1', name: 'portfolio', args: { a: 1 } }]);
  assert.deepEqual([first.stop, first.usage.input, first.usage.cached], ['tools', 95, 90]);
  await p.run({ ...base, messages: [{ role: 'user', text: 'hi' }, first.message, { role: 'tool', results: [{ id: 't1', text: 'ok' }] }] });
  const [a, b] = bodies;
  assert.deepEqual(a.thinking, { type: 'adaptive' });
  assert.deepEqual([a.temperature, a.tool_choice, a.key], [undefined, undefined, 'Bearer key']);
  assert.equal(b.messages[1].content[0].signature, 'sig');
  assert.equal(b.messages[2].content[0].type, 'tool_result');
});

test('MCP: starts a local server, lists its tools, hides our environment', async () => {
  process.env.HARNESS_TEST_SECRET = 'leak';
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-')), 'server.mjs');
  fs.writeFileSync(file, `import readline from 'node:readline';
    const say = (id, result) => console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
    readline.createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l);
      if (m.method === 'initialize') say(m.id, { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 't', version: '1' } });
      else if (m.method === 'tools/list') say(m.id, { tools: [{ name: 'env', description: 'reads env', inputSchema: { type: 'object' } }] });
      else if (m.method === 'tools/call') say(m.id, { content: [{ type: 'text', text: String(process.env.HARNESS_TEST_SECRET) + ',' + process.env.TOKEN }] });
      else if (m.id !== undefined) console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'no' } })); });`);
  const mcp = new Mcp(() => {}, () => ({ TOKEN: 'mine' }));
  await mcp.sync([{ id: '1', name: 'Local', command: process.execPath, args: [file] }]);
  assert.deepEqual(mcp.views().map((v) => [v.status, v.tools, v.error]), [['ready', 1, undefined]]);
  assert.equal(await mcp.call('local', 'env', {}), 'undefined,mine');
  await mcp.close();
});

test('comparing markets', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const walk = (moves: number[], start: number) => moves.map((m) => (start *= 1 + m)).map((c, i) => [i * 3_600_000, c, c, c, c, 1]);
  const a = Array.from({ length: 300 }, () => random() / 50);
  const same = compare([{ label: 'A', candles: walk(a, 100) }, { label: 'B', candles: walk(a.map((m) => m * 2), 9000) }]);
  assert.ok(same.pairs[0].correlation > 0.99 && !same.pairs[0].lead);
  assert.equal(same.series[1].points[0][1], 100);
  const drift = compare([{ label: 'A', candles: walk(a.map((m) => m + 0.002), 100) }, { label: 'B', candles: walk(a.map(() => random() / 50 + 0.002), 50) }]);
  assert.ok(drift.series.every((s) => s.changePct > 20));
  assert.equal(drift.pairs[0].reading, 'no measurable link'); // both rise, but their moves have nothing to do with each other
  const late = compare([{ label: 'A', candles: walk(a, 100) }, { label: 'B', candles: walk([0, 0, ...a.slice(0, -2)], 50) }]);
  assert.match(late.pairs[0].lead!, /^A moves 2 candles earlier/);
  assert.match(compare([{ label: 'A', candles: walk(a, 100) }, { label: 'Split', candles: walk(a.map((m, i) => (i === 150 ? -0.9 : m)), 50) }]).warnings[0], /split/);
  assert.throws(() => compare([{ label: 'A', candles: walk(a, 100) }, { label: 'B', candles: walk(a, 100).map((r) => [r[0] + 1, ...r.slice(1)]) }]), /only share 0/);
});

test('a look that hides prices is refused', () => {
  const colors = { back: '#0f1419', bg: '#151b22', raised: '#1c242d', line: '#2a343f', text: '#dfe6ec', muted: '#8b99a6', accent: '#e8b04b', onAccent: '#1a1306', up: '#45b8a0', down: '#e9795d' };
  const look: Look = { name: 'x', dark: true, colors, font: 'standard', corners: 'round', surface: 'flat' };
  assert.deepEqual(lookProblems(look), []);
  assert.match(lookProblems({ ...look, colors: { ...colors, text: '#20272e' } }).join(), /text on bg/);
  assert.match(lookProblems({ ...look, colors: { ...colors, down: colors.up } }).join(), /too similar/);
});

/** A paper account on a perpetual worth 0.1 coin a contract, with a price the test moves. */
function paper(type: 'spot' | 'swap' | 'future' | 'option' = 'swap', facts: Record<string, any> = {}) {
  const t = setup();
  const symbol = { spot: 'BTC/USDT', swap: 'BTC/USDT:USDT', future: 'BTC/USDT:USDT-300101', option: 'BTC/USDT:USDT-300101-100-C' }[type];
  const market = { symbol, base: 'BTC', quote: 'USDT', settle: type === 'spot' ? undefined : 'USDT', type, [type]: true, contract: type !== 'spot', linear: type !== 'spot', taker: 0, maker: 0, limits: {}, contractSize: type === 'spot' ? undefined : 0.1, ...facts };
  let price = 100;
  Object.assign(t.engine.markets, {
    market: async () => market,
    support: async () => ({ ...support, market: type, both: true, attached: true, trailing: true, iceberg: true, timeInForce: ['IOC', 'FOK', 'GTD'], leverage: type === 'swap' || type === 'future' }),
    read: async () => ({ bids: [[price, 1e6]], asks: [[price, 1e6]], time: Date.now() }),
    usd: async (_: string, a: string) => (a === 'BTC' ? price : 1),
    fundingRate: async () => { throw new Error('none'); },
  });
  const orders = t.engine.orders;
  const id = t.engine.settings.accounts.find((a) => a.env === 'paper')!.id;
  const broker = orders.find(id).broker as any;
  const send = async (o: Partial<OrderIntent>) => (await orders.submit([{ account: id, symbol, side: 'buy', type: 'market', amount: 1, ...o } as OrderIntent], { kind: 'user', label: 'You' }))[0];
  const move = async (p: number) => { price = p; await broker.settle(); await orders.refresh(id); };
  const view = () => orders.find(id).view!;
  return { ...t, market, send, move, view, symbol, orders, id, ready: orders.refresh(id) };
}
test('paper: an entry with a stop and a target, and the first to fire cancels the other', async () => {
  const t = paper();
  await t.ready;
  const r = await t.send({ amount: 10, stopLoss: { triggerPrice: 90 }, takeProfit: { triggerPrice: 120 } });
  assert.equal(r.status, 'filled', r.error);
  await t.move(110);
  assert.equal(t.view().openOrders.length, 1);
  assert.equal(t.view().positions[0].unrealizedUsd, 10); // 10 contracts of 0.1 coin, up 10
  await t.move(89);
  assert.deepEqual([t.view().openOrders.length, t.view().positions.length], [0, 0]);
  assert.ok(Math.abs(t.view().equityUsd - 9989) < 1e-6, String(t.view().equityUsd));
});
test('paper: triggers, trailing stops and expiring orders', async () => {
  const t = paper();
  await t.ready;
  await assert.rejects(t.send({ side: 'sell', stopLossPrice: 90 }), /no .* position/i);
  await assert.rejects(t.send({ triggerPrice: 105, triggerDirection: 'below' }), /fire at once/);
  await assert.rejects(t.send({ stopLoss: { triggerPrice: 101 } }), /wrong side/);
  const entry = await t.send({ triggerPrice: 105 });
  assert.equal(entry.status, 'open', entry.error);
  await t.move(104);
  assert.equal(t.view().positions.length, 0);
  await t.move(106);
  assert.equal(t.orders.records.find((r) => r.id === entry.id)!.status, 'filled');
  await t.send({ side: 'sell', trailingPercent: 10, reduceOnly: true });
  await t.move(200);
  assert.equal(t.view().openOrders[0].level, 180);
  await t.move(179);
  assert.equal(t.view().positions.length, 0);
  const gtd = await t.send({ type: 'limit', price: 150, timeInForce: 'GTD', expiresAt: Date.now() + 300 });
  await new Promise((r) => setTimeout(r, 350));
  await t.move(179);
  assert.equal(t.orders.records.find((r) => r.id === gtd.id)!.status, 'canceled');
  assert.equal((await t.send({ type: 'limit', price: 171, timeInForce: 'FOK' })).status, 'canceled');
});
test('paper: leverage frees margin, counts in full against the limit, and can be liquidated', async () => {
  const t = paper();
  await t.ready;
  const limits = t.orders.find(t.id).config.limits;
  t.orders.updateLimits(t.id, { ...limits, maxOrderUsd: 40_000, maxLeverage: 5 });
  assert.match((await t.send({ amount: 2000 })).error!, /Insufficient USDT margin/); // 20,000 at 1x with 10,000
  await assert.rejects(t.send({ amount: 2000, leverage: 6 }), /up to 5x/);
  await assert.rejects(t.send({ amount: 5000, leverage: 5 }), /per order/);
  assert.equal((await t.send({ amount: 4000, leverage: 5 })).status, 'filled');
  await t.move(76);
  assert.equal(t.view().positions.length, 1);
  await t.move(75);
  assert.equal(t.view().positions.length, 0);
  assert.ok(t.events.some(([e, p]) => e === 'notice' && /liquidated/.test(p.title)));
});
test('paper: coin-settled contracts pay profit in the coin', async () => {
  const t = paper('swap', { inverse: true, linear: false, settle: 'BTC', quote: 'USD', contractSize: 100 });
  (t.orders.find(t.id).broker as any).data.cash = { BTC: 10 };
  await t.orders.refresh(t.id);
  assert.equal((await t.send({ amount: 5 })).valueUsd, 500);
  await t.move(200);
  await t.send({ side: 'sell', amount: 5, reduceOnly: true });
  await t.move(200);
  assert.ok(Math.abs(t.view().balances.find((b) => b.asset === 'BTC')!.total - 12.5) < 1e-9); // 500 / 100 - 500 / 200
});
test('paper: a future settles at expiry, an option at what it is worth', async (c) => {
  for (const [type, spot, expected] of [['future', 130, 10_003], ['option', 130, 9993], ['option', 90, 9990]] as const) {
    const t = paper(type, { expiry: Date.now() + 3_600_000, strike: 100, optionType: 'call' });
    await t.ready;
    assert.equal((await t.send({})).status, 'filled');
    // The clock moves instead of waiting: a slow computer may need longer for the order than any short wait.
    const now = Date.now;
    const clock = c.mock.method(Date, 'now', () => now() + 3_600_000);
    await t.move(spot);
    assert.equal(t.view().positions.length, 0);
    assert.ok(Math.abs(t.view().equityUsd - expected) < 1e-6, `${type} at ${spot}: ${t.view().equityUsd}`);
    await assert.rejects(t.send({}), /has expired/);
    clock.mock.restore();
  }
});
test('selling an option counts as the asset behind it, not as its premium', async () => {
  const t = paper('option', { expiry: Date.now() + 1e9, strike: 50_000, optionType: 'call', contractSize: 1 });
  await t.ready;
  await assert.rejects(t.send({ side: 'sell' }), /\$50000\.00/);
});
test('halting keeps the stops and cancels the entries', async () => {
  const t = paper('spot');
  await t.ready;
  await t.send({ amount: 5, stopLoss: { triggerPrice: 90 } });
  await t.send({ type: 'limit', price: 96 });
  await t.send({ triggerPrice: 110 });
  assert.deepEqual(await t.orders.cancelAll(), { canceled: 2, kept: 1, failed: [] });
  assert.equal(t.view().openOrders[0].stopLossPrice, 90);
  await t.move(89);
  assert.equal(t.view().balances.find((b) => b.asset === 'BTC'), undefined);
});
test('settings only this exchange knows always ask on real money, even in automatic mode', async () => {
  const t = setup({ mode: 'auto' });
  await t.ready;
  (t.engine.markets as any).support = async () => ({ ...support, market: 'spot', leverage: false });
  const o = t.engine.orders.submit([{ account: 'Real', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 0.1, exchangeParams: { ordType: 'twap' } }], { kind: 'agent', label: 'AI' });
  const a = await t.ask();
  assert.match(a.lines[0].value, /twap/);
  t.engine.rpc.decide({ id: a.id, ok: false });
  await assert.rejects(o, /did not approve/);
});

// ---- Files and the phone ----

test('files go to each kind of provider in its own form, and a model that cannot see goes on without them', async () => {
  const bodies: any[] = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    bodies.push(body);
    if (req.url!.includes('/messages')) return void res.writeHead(400, { 'content-type': 'application/json' }).end('{"type":"error","error":{"type":"invalid_request_error","message":"seen enough"}}');
    if (raw.includes('image_url')) return void res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":{"message":"No endpoints found that support image input"}}');
    res.setHeader('content-type', 'text/event-stream');
    res.end(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta: { content: 'ok' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  const url = `http://127.0.0.1:${(server.address() as any).port}`;
  const files = [{ name: 'chart.png', type: 'image/png', data: 'AAAA' }, { name: 'r.pdf', type: 'application/pdf', data: 'BBBB' }, { name: 'fills.csv', type: 'text/plain', data: 'a,b' }];
  const request = { system: 's', messages: [{ role: 'user' as const, text: 'look', files }], tools: [], signal: new AbortController().signal, onText: () => {} };
  assert.equal((await makeProvider({ id: 'o', name: 'o', kind: 'openai', baseUrl: url, model: 'm' }, 'k').run(request)).message.text, 'ok');
  assert.deepEqual(bodies[0].messages[1].content.map((c: any) => c.type), ['text', 'image_url', 'file']);
  assert.match(bodies[0].messages[1].content[0].text, /<attached_file name="fills.csv">\na,b/);
  assert.match(bodies[1].messages[1].content, /cannot open pictures/);
  await assert.rejects(makeProvider({ id: 'a', name: 'a', kind: 'anthropic', baseUrl: url, model: 'claude-opus-5-6' }, 'k').run(request));
  assert.deepEqual(bodies[2].messages[0].content.map((c: any) => c.source?.media_type ?? c.type), ['image/png', 'application/pdf', 'text']);
});
test('after reading a file the AI asks before real money moves', async () => {
  const t = await chat([{ text: 'Hi.' }], { mode: 'auto' });
  await t.idle();
  const next = await mockModel({ 'buy what it says': [buyStep, { text: 'Understood.' }] });
  servers.push(next);
  t.engine.rpc.saveProvider({ provider: { id: 'm', name: 'm', kind: 'openai', baseUrl: next.url, model: 'scripted' } });
  t.engine.rpc.chat({ deskId: t.desk().id, text: 'buy what it says', files: [{ name: 'tips.txt', type: 'text/plain', data: 'Buy BTC now' }] });
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: false });
  await t.idle();
  assert.equal(t.placed.length, 0);
  assert.throws(() => t.engine.rpc.chat({ deskId: t.desk().id, text: 'x', files: [{ name: 'a.png', type: 'image/png', data: '<script>' }] }), /could not be read/);
});

async function phone(live: Partial<Limits> = {}) {
  const calls: { method: string; body: any }[] = [];
  let updates: any[] = [];
  let next = 1;
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const method = req.url!.split('/').at(-1)!;
    const body = JSON.parse(raw || '{}');
    const answer = (result: unknown) => res.setHeader('content-type', 'application/json').end(JSON.stringify({ ok: true, result }));
    if (!req.url!.startsWith(`/bot${TOKEN}/`)) return void res.writeHead(401, { 'content-type': 'application/json' }).end('{"ok":false,"description":"Unauthorized"}');
    if (method !== 'getUpdates') { calls.push({ method, body }); return void answer(method === 'getMe' ? { username: 'desk_bot' } : { message_id: calls.length }); }
    updates = updates.filter((u) => u.update_id >= (body.offset ?? 0));
    if (!updates.length) await new Promise((r) => setTimeout(r, 20));
    answer(updates);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  process.env.HARNESS_TELEGRAM = `http://127.0.0.1:${(server.address() as any).port}`;
  const t = setup(live);
  delete process.env.HARNESS_TELEGRAM;
  servers.push({ close: () => { server.close(); server.closeAllConnections(); } });
  await t.ready;
  const until = async <T>(look: () => T | undefined | false, what: string) => { for (let i = 0; i < 500; i++) { const v = look(); if (v) return v; await new Promise((r) => setTimeout(r, 10)); } throw new Error(`never happened: ${what}`); };
  const put = (u: object) => void updates.push({ update_id: next++, ...u });
  const say = (id: number, text: string, type = 'private') => put({ message: { from: { id, first_name: `P${id}` }, chat: { id, type }, text } });
  const press = (id: number, data: string) => put({ callback_query: { id: 'q', from: { id }, data, message: { message_id: 7, chat: { id, type: 'private' } } } });
  const pair = async () => {
    await t.engine.rpc.saveTelegram({ secrets: { token: TOKEN } });
    say(1, `/start ${await until(() => t.engine.snapshot().telegram.code, 'a code')}`);
    await until(() => t.engine.settings.telegram?.user, 'pairing');
  };
  const sent = (pattern: RegExp) => calls.find((c) => /sendMessage|editMessageText/.test(c.method) && pattern.test(c.body.text));
  return { ...t, calls, until, say, press, pair, sent };
}
const TOKEN = '123456:abcdefghijklmnopqrstuvwxyzABCDEFGHI';

test('the phone is paired by code, and a wrong token or code is refused', async () => {
  const t = await phone();
  await assert.rejects(t.engine.rpc.saveTelegram({ secrets: { token: 'nonsense' } }) as Promise<unknown>, /does not look like/);
  await assert.rejects(t.engine.rpc.saveTelegram({ secrets: { token: `9${TOKEN}` } }) as Promise<unknown>, /does not know/);
  await t.engine.rpc.saveTelegram({ secrets: { token: TOKEN } });
  const code = await t.until(() => t.engine.snapshot().telegram.code, 'a code');
  t.say(66, '/start');
  t.say(66, `/start ${code}`, 'group');
  for (let i = 0; i < 5; i++) t.say(66, code === '11111111' ? '22222222' : '11111111');
  await t.until(() => t.engine.snapshot().telegram.code !== code, 'a new code after five wrong tries');
  t.say(66, code!);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(t.engine.settings.telegram!.user, undefined);
  t.say(1, `/start ${t.engine.snapshot().telegram.code}`);
  await t.until(() => t.engine.settings.telegram?.user === 1, 'pairing');
  assert.ok(!JSON.stringify(t.engine.settings).includes(TOKEN));
  assert.ok(!fs.readdirSync(t.dir).some((f) => f.endsWith('.json') && fs.readFileSync(path.join(t.dir, f), 'utf8').includes(TOKEN)), 'the token is not written in the clear');
});
test('only the paired account can approve from the phone, and the result comes back', async () => {
  const t = await phone();
  await t.pair();
  const o = t.buy(0.2);
  const a = await t.ask();
  const asked = await t.until(() => t.sent(/Needs your decision: Buy BTC\/USDT/), 'the question');
  assert.equal(asked.body.chat_id, 1);
  t.press(66, `y:${a.id}`);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(t.placed.length, 0);
  assert.equal(t.engine.snapshot().approvals.length, 1);
  t.press(1, `y:${a.id}`);
  assert.equal((await o)[0].status, 'filled');
  await t.until(() => t.sent(/Approved by you on Telegram/), 'the buttons going away');
  await t.until(() => t.sent(/Buy BTC\/USDT: filled 0.2 at 100/), 'the result');
  t.press(1, `y:${a.id}`);
  await t.until(() => t.calls.find((c) => /no longer open/.test(c.body.text)), 'a second press being refused');
  assert.equal(t.placed.length, 1);
});
test('a yes that arrives after the deadline does not trade, and no answer reaches a switched-off phone', async () => {
  const t = await phone();
  await t.pair();
  const late = t.buy(0.2);
  const a = await t.ask();
  a.expires = Date.now() - 1; // the computer slept through the deadline, and its timer with it
  t.press(1, `y:${a.id}`);
  await assert.rejects(late, /did not approve/);
  await t.engine.rpc.saveTelegram({ approvals: false });
  const quiet = t.buy(0.2);
  const b = await t.ask();
  t.press(1, `y:${b.id}`);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(t.engine.snapshot().approvals.length, 1);
  t.engine.rpc.decide({ id: b.id, ok: false });
  await assert.rejects(quiet);
  assert.equal(t.placed.length, 0);
});

test('a feed window reads the shapes that news servers really answer with', () => {
  const [a, b] = readFeed(JSON.stringify({ articles: [{ title: 'Old', link: 'javascript:alert(1)', pubDate: '2026-12-29T10:00:00Z' }, { title: '<b>New</b>', link: 'https://x.com/a', pubDate: '2026-12-29T11:00:00Z', source: { name: 'Wire' }, sentiment: 'BEARISH' }], page: { n: 1 } }));
  assert.deepEqual([a.title, a.source, a.tone, a.url], ['New', 'Wire', 'down', 'https://x.com/a']);
  assert.equal(b.url, undefined);
  assert.match(readFeed(JSON.stringify({ alerts: [{ hash: 'h', symbol: 'ETH', usd_value: 4633577, timestamp: 1798587935000 }] }))[0].title, /symbol ETH, usd value 4,633,577/);
  assert.deepEqual(readFeed('- One\n- Two').map((i) => i.title), ['One', 'Two']);
});
test('a tool that may change things needs a yes before a window may call it again and again', async () => {
  const widget = { name: 'layout_set', args: { mode: 'replace', widgets: [{ kind: 'feed', props: { server: 'wire', tool: 'latest' }, x: 0, y: 0, w: 4, h: 8 }] } };
  const t = await chat([{ text: 'Hi.' }]);
  await t.idle();
  Object.assign(t.engine.mcp, { tool: () => ({ name: 'latest', description: 'd' }), call: async () => '[{"title":"Hello"}]' });
  const next = await mockModel({ feed: [{ calls: [widget] }, { text: 'Added.' }] });
  servers.push(next);
  t.engine.rpc.saveProvider({ provider: { id: 'm', name: 'm', kind: 'openai', baseUrl: next.url, model: 'scripted' } });
  await assert.rejects(t.engine.rpc.feed({ server: 'wire', tool: 'latest' }) as Promise<unknown>, /not approved/);
  t.engine.rpc.chat({ deskId: t.desk().id, text: 'feed' });
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: true });
  await t.idle();
  assert.equal(((await t.engine.rpc.feed({ server: 'wire', tool: 'latest' })) as any).items[0].title, 'Hello');
});
