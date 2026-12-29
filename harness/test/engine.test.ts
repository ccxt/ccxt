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
import { runBacktest } from '../src/engine/strategies';
import { makeProvider } from '../src/engine/agent/providers';
import type { Limits, OrderIntent } from '../src/shared/types';
import { mockModel, type Step } from './mock-model';

globalThis.fetch = new Proxy(globalThis.fetch, { apply: (f, self, args) => (String(args[0]?.url ?? args[0]).includes('127.0.0.1') ? Reflect.apply(f, self, args) : Promise.reject(new Error('offline test'))) });

const limits: Limits = { mode: 'auto', maxOrderUsd: 100, maxDailyUsd: 250, maxDailyLossUsd: 50, maxOrdersPerMinute: 5, allowedSymbols: [] };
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

function setup(live: Partial<Limits> = {}) {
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
  const config = { id: 'live', name: 'Real', exchange: 'okx', env: 'live' as const, limits: { ...LIVE_LIMITS, ...live } };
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
  assert.ok(names.includes('trading_halt') && !names.some((n) => /resume|limit|setting|account_save|withdraw|transfer/.test(n)), names.join());
  t.engine.rpc.resume({});
  const again = t.buy(0.1);
  t.engine.rpc.decide({ id: (await t.ask()).id, ok: true });
  assert.equal((await again)[0].status, 'filled');
});
test('a panel has no way to change limits, resume or answer an approval', async () => {
  const t = setup();
  for (const m of ['decide', 'resume', 'saveAccount', 'snapshot', 'chat', 'strategyStart']) await assert.rejects(t.engine.panel('d', m, {}), /cannot call/);
});

async function chat(steps: Step[], live: Partial<Limits> = {}) {
  const t = setup(live);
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
