// Places small orders on an exchange's demo or testnet account, through the same path the app uses, and cleans up after itself.
// Run with: BINANCE_APIKEY=... BINANCE_SECRET=... npm run test:account -- binance demo
// The second argument is what the exchange calls its test environment in the app: demo or sandbox. Real money is refused.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine } from '../src/engine/engine';
import type { OrderRecord } from '../src/shared/types';

const [exchange, env, symbol = 'BTC/USDT'] = process.argv.slice(2);
assert.ok(exchange && (env === 'demo' || env === 'sandbox'), 'Usage: account.ts <exchange> <demo|sandbox> [symbol]');
const secrets = Object.fromEntries(['apiKey', 'secret', 'password', 'uid', 'walletAddress', 'privateKey'].map((k) => [k, process.env[`${exchange}_${k}`.toUpperCase()]]).filter(([, v]) => v)) as Record<string, string>;
const hide = (text: string) => Object.values(secrets).reduce((t, s) => t.split(s).join('[hidden]'), text);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-account-'));
const engine = new Engine(dir, {}, path.resolve('playbooks'), () => {});
const { orders, markets } = engine as any;
const failed: string[] = [];
const step = async (name: string, work: () => Promise<unknown>) => {
  const t = Date.now();
  try {
    const note = await work();
    console.log(`ok    ${name} (${Date.now() - t} ms)${note ? `: ${note}` : ''}`);
  } catch (e: any) {
    failed.push(name);
    console.log(`FAIL  ${name}: ${hide(String(e.message)).slice(0, 500)}`);
  }
};
const user = { kind: 'user', label: 'You' };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const settle = async (o: OrderRecord) => {
  for (let i = 0; i < 20 && o.status === 'open'; i++) { await wait(500); await orders.refresh('test'); }
  return o;
};
const base = symbol.split('/')[0];
const free = () => orders.find('test').state?.balances.find((b: any) => b.asset === base)?.free ?? 0;

let usable = false;
await step('connects and reads the balance', async () => {
  const limits = { ...engine.snapshot().settings.accounts[0].limits, mode: 'ask', maxOrderUsd: 25, maxDailyUsd: 250, maxDailyLossUsd: 1e9, maxOrdersPerMinute: 30, allowedSymbols: [] };
  const view: any = await engine.rpc.saveAccount({ account: { id: 'test', name: 'Test account', exchange, env, limits }, secrets });
  assert.ok(!view.error, view.error);
  usable = true;
  return `${view.balances.length} assets, ${view.openOrders.length} open orders`;
});
if (usable) {
  const book = await markets.read({ id: '', kind: 'book', exchange, symbol });
  const market = await markets.market(exchange, symbol);
  const round = (v: number) => Number(v.toPrecision(3));
  const size = round(Math.max(12 / book.asks[0][0], (market.limits?.amount?.min ?? 0) * 1.2));
  await step('a limit order rests, is seen as open, and cancels', async () => {
    const [o] = await orders.submit([{ account: 'test', symbol, side: 'buy', type: 'limit', amount: size, price: round(book.bids[0][0] * 0.9) }], user);
    assert.equal(o.status, 'open', o.error);
    await orders.refresh('test');
    assert.ok(orders.find('test').state.open.some((x: any) => x.exchangeId === o.exchangeId), 'not listed as open');
    const done = await orders.cancel(o.id);
    assert.equal(done.status, 'canceled');
    return `${o.amount} ${base} at ${o.price}`;
  });
  const before = free();
  let bought: OrderRecord | undefined;
  await step('a market buy fills', async () => {
    [bought] = await orders.submit([{ account: 'test', symbol, side: 'buy', type: 'market', amount: size }], user);
    await settle(bought!);
    assert.equal(bought!.status, 'filled', bought!.error);
    return `${bought!.filled} ${base} at ${bought!.average}, fee $${bought!.feeUsd.toFixed(4)}`;
  });
  await step('the same amount sells again', async () => {
    assert.ok(bought?.filled, 'nothing was bought');
    await orders.refresh('test');
    const amount = Math.min(bought!.filled, free() - before > 0 ? free() - before : bought!.filled);
    const [o] = await orders.submit([{ account: 'test', symbol, side: 'sell', type: 'market', amount }], user);
    await settle(o);
    assert.equal(o.status, 'filled', o.error);
    return `${o.filled} ${base} at ${o.average}`;
  });
  await step('an order over the limit is refused', async () => {
    await assert.rejects(orders.submit([{ account: 'test', symbol, side: 'buy', type: 'market', amount: size * 4 }], user), /allows \$25/);
  });
  await step('an AI order waits for a click, and a no sends nothing', async () => {
    const count = orders.records.length;
    const asked = orders.submit([{ account: 'test', symbol, side: 'buy', type: 'market', amount: size }], { kind: 'agent', label: 'AI' });
    asked.catch(() => {});
    await wait(1500);
    const [approval] = engine.snapshot().approvals;
    assert.ok(approval, 'no approval was asked');
    await engine.rpc.decide({ id: approval.id, ok: false });
    await assert.rejects(asked, /did not approve/);
    assert.equal(orders.records.length, count);
  });
  await step('nothing is left behind', async () => {
    await orders.refresh('test');
    const mine = new Set(orders.records.map((r: any) => r.exchangeId));
    assert.equal(orders.find('test').state.open.filter((o: any) => mine.has(o.exchangeId)).length, 0);
  });
}
await engine.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(failed.length ? `\n${failed.length} failed: ${failed.join(', ')}` : '\nAll passed');
process.exit(failed.length ? 1 : 0);
