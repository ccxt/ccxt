// Talks to real exchanges (public data, paper money). Run with: npm run test:live
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine } from '../src/engine/engine';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-live-'));
const events: Record<string, number> = {};
const engine = new Engine(dir, {}, path.resolve('playbooks'), (e) => (events[e] = (events[e] ?? 0) + 1));
const tools = (engine as any).tools;
const desk = engine.snapshot().desks[0].id;
let tainted = false;
const ctx = { deskId: desk, signal: new AbortController().signal, taint: () => (tainted = true), tainted: () => tainted };
const use = async (name: string, args: any) => {
  const t = tools.get(name);
  return t.run(t.input.parse(args), ctx);
};
const step = async (name: string, f: () => Promise<unknown>) => {
  const s = Date.now();
  try {
    const r = await f();
    console.log(`ok    ${name} (${Date.now() - s} ms)  ${JSON.stringify(r)?.slice(0, 330) ?? ''}`);
  } catch (e: any) {
    console.log(`FAIL  ${name} (${Date.now() - s} ms)  ${e.stack?.slice(0, 700)}`);
    process.exitCode = 1;
  }
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

await step('market search', () => use('market_search', { exchange: 'okx', query: 'BTC/USDT', limit: 3 }));
await step('market data', () => use('market_data', { exchange: 'okx', symbol: 'BTC/USDT:USDT', include: ['ticker', 'book', 'candles', 'funding'], timeframe: '1h', limit: 2 }));
await Promise.all([
  step('arbitrage scan', async () => (await use('market_scan', { kind: 'arbitrage', exchanges: ['okx', 'kucoin', 'bitget', 'gate'], symbols: ['BTC/USDT', 'SOL/USDT'] })).map((r: any) => [r.best, r.venues.length])),
  step('funding scan', async () => (await use('market_scan', { kind: 'funding', exchanges: ['okx', 'bitget'] })).slice(0, 2)),
  step('movers', async () => (await use('market_scan', { kind: 'movers', exchanges: ['okx'] })).slice(0, 2)),
  step('best route', async () => use('best_route', { from: 'USDT', to: 'BTC', amount: 1000 })),
]);
await step('paper order spot', async () => {
  const [r] = await use('order_place', { orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 0.01, reason: 'test' }] });
  assert.equal(r.status, 'filled');
  return r;
});
await step('order above the limit is refused', () => assert.rejects(use('order_place', { orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 0.15, reason: 'test' }] }), /per order/));
await step('typo price is refused', () => assert.rejects(use('order_place', { orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'buy', type: 'limit', amount: 0.001, price: 900000, reason: 'test' }] }), /typing mistake/));
await step('paper short and close', async () => {
  const open = await use('order_place', { orders: [{ account: 'Paper OKX', symbol: 'ETH/USDT:USDT', side: 'sell', type: 'market', amount: 1, reason: 'test' }] });
  await engine.orders.refresh('paper_okx');
  const view = engine.orders.views().find((v) => v.id === 'paper_okx')!;
  assert.equal(view.positions[0].amount, -1);
  await use('order_place', { orders: [{ account: 'Paper OKX', symbol: 'ETH/USDT:USDT', side: 'buy', type: 'market', amount: 1, reduceOnly: true, reason: 'test' }] });
  await engine.orders.refresh('paper_okx');
  assert.equal(engine.orders.views().find((v) => v.id === 'paper_okx')!.positions.length, 0);
  return [open[0].status, view.equityUsd];
});
let id = '';
await step('strategy: save, run, trade', async () => {
  const s: any = await use('strategy_save', {
    name: 'Smoke', description: 'buys once', accounts: ['Paper OKX', 'Paper KuCoin'], everySeconds: 1, params: { usd: 50 },
    inputs: [{ id: 'a', kind: 'book', exchange: 'okx', symbol: 'SOL/USDT' }, { id: 'b', kind: 'book', exchange: 'kucoin', symbol: 'SOL/USDT' }],
    code: `function onTick(ctx) { const a = ctx.data.a.asks[0][0], b = ctx.data.b.asks[0][0]; const metrics = { spreadBps: (b / a - 1) * 1e4 };
      if (ctx.state.done) return { metrics }; ctx.state.done = true; ctx.log('buying');
      return { metrics, orders: ['Paper OKX', 'Paper KuCoin'].map((account) => ({ account, symbol: 'SOL/USDT', side: 'buy', type: 'market', amount: ctx.params.usd / a })) }; }`,
  });
  id = s.id;
  await use('strategy_control', { id, action: 'start' });
  await wait(4500);
  const v: any = await use('strategy_inspect', { id });
  assert.equal(v.status, 'running');
  assert.equal(v.orders, 2, JSON.stringify(v.log));
  return [v.ticks, v.metrics, v.log.map((l: any) => l.text)];
});
await step('backtest on real candles', async () => {
  const code = /```js\n(function onTick[\s\S]*?)```/.exec(fs.readFileSync('playbooks/strategy-code.md', 'utf8'))![1];
  const s: any = await use('strategy_save', { name: 'Trend', description: 'playbook example', accounts: ['Paper OKX'], everySeconds: 60, params: { fast: 20, slow: 100, usd: 5000 }, inputs: [{ id: 'btc', kind: 'candles', exchange: 'okx', symbol: 'BTC/USDT', timeframe: '1h', limit: 300 }], code });
  return use('strategy_backtest', { id: s.id, days: 90 });
});
await step('broken strategy is rejected with its line', () => assert.rejects(use('strategy_save', { name: 'Bad', description: '', accounts: [], everySeconds: 5, params: {}, inputs: [{ id: 'a', kind: 'ticker', exchange: 'okx', symbol: 'BTC/USDT' }], code: 'function onTick(ctx) {\n  return ctx.data.nope.last;\n}' }), /line 2/));
await step('prediction market', async () => {
  const text: string = await use('prediction_search', { exchange: 'polymarket', query: 'bitcoin' });
  const outcome = /"outcome":"([^"]+)"/.exec(text)![1];
  await use('paper_account', { exchange: 'polymarket', name: 'Paper Polymarket', start: { USDC: 500 } });
  const data = await use('market_data', { exchange: 'polymarket', symbol: outcome, include: ['ticker', 'book'] });
  const ask = data.book.asks[0];
  const [r] = ask ? await use('order_place', { orders: [{ account: 'Paper Polymarket', symbol: outcome, side: 'buy', type: 'limit', price: ask[0], amount: Math.min(10, ask[1]), reason: 'test' }] }) : [{ status: 'no asks' }];
  return [outcome, data.ticker, ask, r.status, r.error];
});
await step('halt cancels and blocks', async () => {
  await use('order_place', { orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'sell', type: 'limit', amount: 0.001, price: 200000, reason: 'rests' }] });
  const text = await use('trading_halt', { reason: 'test' });
  assert.match(text, /^1 open orders canceled/);
  assert.equal(engine.strategies.get(id).status, 'stopped');
  await assert.rejects(use('order_place', { orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: 0.001, reason: 'x' }] }), /halted/);
  await assert.rejects(use('strategy_control', { id, action: 'start' }), /halted/);
  engine.rpc.resume({});
  return text;
});
await step('news', async () => (await use('news_search', { limit: 3 })).slice(0, 300));
console.log('events', events);
await engine.close();
process.exit();
