/**
 * Records live public order books, then studies and trades them in a replay. No keys, no real orders.
 *   npm run test:record            (18 minutes)
 *   npm run test:record -- 11      (11 minutes, too short for the final test)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine } from '../src/engine/engine';

const minutes = Number(process.argv[2] ?? 18);
const dir = process.env.HARNESS_DATA ?? fs.mkdtempSync(path.join(os.tmpdir(), 'record-'));
const engine = new Engine(dir, {}, path.join(import.meta.dirname, '../playbooks'), (e, p: any) => e === 'notice' && console.log('notice:', p.title, p.text));
const markets = [['okx', 'BTC/USDT'], ['kucoin', 'BTC/USDT'], ['okx', 'BTC/USDT:USDT'], ['bitget', 'ETH/USDT']];
for (const [exchange, symbol] of markets) await engine.recorder.start(exchange, symbol);
const until = Date.now() + minutes * 60_000;
while (Date.now() < until) await new Promise((r) => setTimeout(r, Math.min(60_000, until - Date.now())));
console.table(engine.recorder.views().map((v) => ({ market: `${v.exchange} ${v.symbol}`, status: v.status, minutes: ((v.to! - v.from!) / 60_000).toFixed(1), KB: Math.round(v.bytes / 1000), gaps: v.gaps, problem: v.problem })));

const book = (id: string, exchange: string, symbol = 'BTC/USDT') => ({ id, kind: 'book' as const, exchange, symbol });
const base = { deskId: 'd', description: '', everySeconds: 1 };
const study = await engine.strategies.save({ ...base, name: 'Spread study', accounts: [], params: {}, inputs: [book('a', 'okx'), book('b', 'kucoin')], code: `function onTick(ctx) {
  const { a, b } = ctx.data;
  return { metrics: { grossBps: Math.max(b.bids[0][0] / a.asks[0][0], a.bids[0][0] / b.asks[0][0]) * 1e4 - 1e4, okxSpreadBps: (a.asks[0][0] / a.bids[0][0] - 1) * 1e4 } };
}` });
const maker = await engine.strategies.save({ ...base, name: 'Quotes', accounts: ['Paper OKX'], params: { edgeBps: 0 }, inputs: [book('a', 'okx')], code: `function onTick(ctx) {
  const { bids, asks } = ctx.data.a, me = ctx.accounts['Paper OKX'], held = me.balances.BTC?.total ?? 0;
  const k = 1 - ctx.params.edgeBps / 1e4, o = me.openOrders, orders = [], side = held > 0.0005 ? 'sell' : 'buy';
  const price = side === 'buy' ? bids[0][0] * k : asks[0][0] / k;
  if (o.length && Math.abs(o[0].price / price - 1) > 0.0001) return { cancel: o.map((x) => x.id) };
  if (!o.length) orders.push({ account: 'Paper OKX', symbol: 'BTC/USDT', side, type: 'limit', price, amount: side === 'sell' ? held : 0.01, reason: 'quote' });
  return { orders, metrics: { held } };
}` });
for (const [name, options] of [['study', {}], ['maker', {}], ['maker, 2 s late', { delayMs: 2000 }], ['final', { final: true }]] as const) {
  if (name === 'final' && minutes < 17.5) continue;
  const at = Date.now();
  const { equity, ...r } = await engine.strategies.replay(name === 'study' ? study.id : maker.id, options);
  console.log(`\n${name}, replayed in ${Date.now() - at} ms`, r);
  assert.ok(r.ticks > 100 && r.skippedPct < 20, 'the strategy should run most of the time');
}
await engine.close();
process.exit();
