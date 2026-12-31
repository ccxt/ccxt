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
const only = new RegExp(process.env.ONLY ?? '');
const step = async (name: string, work: () => Promise<unknown>) => {
  if (!only.test(name) && !/^(connects|sells|nothing)/.test(name)) return;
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
  const limits = { ...engine.snapshot().settings.accounts[0].limits, mode: 'ask', maxOrderUsd: 25, maxDailyUsd: 250, maxDailyLossUsd: 1e9, maxOrdersPerMinute: 30, maxLeverage: 3, allowedSymbols: [] };
  const view: any = await engine.rpc.saveAccount({ account: { id: 'test', name: 'Test account', exchange, env, limits }, secrets });
  assert.ok(!view.error, view.error);
  usable = true;
  return `${view.balances.length} assets, ${view.openOrders.length} open orders`;
});
if (usable) {
  const book = await markets.read({ id: '', kind: 'book', exchange, symbol });
  const market = await markets.market(exchange, symbol);
  const round = (v: number) => Number(v.toPrecision(3));
  const started = free();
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
  const before = started;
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
  const support = await markets.support(exchange, symbol);
  const mid = book.asks[0][0];
  /** Places a conditional order far from the price, finds it in the exchange's list, and cancels it. */
  const waits = (name: string, ok: boolean, more: Record<string, unknown>, buyFirst = false) => step(name, async () => {
    if (!ok) return 'not offered on this market';
    if (buyFirst) await orders.submit([{ account: 'test', symbol, side: 'buy', type: 'market', amount: size * 1.35 }], user);
    await orders.refresh('test');
    const [o] = await orders.submit([{ account: 'test', symbol, side: 'sell', type: 'market', amount: size * 1.3, ...more }], user);
    assert.equal(o.status, 'open', o.error);
    await orders.refresh('test');
    const seen = orders.find('test').state.open.find((x: any) => x.exchangeId === o.exchangeId);
    const done = await orders.cancel(o.id);
    assert.equal(done.status, 'canceled', done.error);
    await orders.refresh('test');
    assert.ok(!orders.find('test').state.open.some((x: any) => x.exchangeId === o.exchangeId), 'still open after canceling');
    assert.ok(seen, 'the exchange did not list it');
    return `listed as ${JSON.stringify({ trigger: seen.triggerPrice, stop: seen.stopLossPrice, target: seen.takeProfitPrice, trail: seen.trailingPercent, protective: seen.protective })}`;
  });
  await waits('a trigger order', support.trigger, { side: 'buy', triggerPrice: round(mid * 0.8) });
  await waits('a trigger limit order', support.trigger, { side: 'buy', type: 'limit', price: round(mid * 0.79), triggerPrice: round(mid * 0.8) });
  await waits('a stop loss', support.stopLoss, { stopLossPrice: round(mid * 0.8) }, true);
  await waits('a take profit', support.takeProfit, { takeProfitPrice: round(mid * 1.2) });
  await waits('a stop loss and take profit in one', support.both, { stopLossPrice: round(mid * 0.8), takeProfitPrice: round(mid * 1.2) });
  await waits('a trailing stop', support.trailing, { trailingPercent: 5 });
  await step('an exit fires and is followed to its fill', async () => {
    if (!support.both) return 'not offered on this market';
    await orders.submit([{ account: 'test', symbol, side: 'buy', type: 'market', amount: size * 1.35 }], user);
    const now = await markets.read({ id: '', kind: 'book', exchange, symbol });
    const near = (v: number) => Number(v.toPrecision(7));
    // One step on either side of the price, so the next small move fires one of them.
    const [o] = await orders.submit([{ account: 'test', symbol, side: 'sell', type: 'market', amount: size * 1.3, stopLossPrice: near(now.bids[0][0] * 0.9999), takeProfitPrice: near(now.asks[0][0] * 1.0001) }], user);
    assert.ok(o.exchangeId, o.error);
    for (let i = 0; i < 10 && o.status === 'open'; i++) { await wait(1000); await orders.refresh('test'); }
    if (o.status === 'open') { await orders.cancel(o.id); return 'the price did not move in time, so this was canceled'; }
    assert.equal(o.status, 'filled', o.error);
    assert.ok(o.average > 0 && o.filled > size, `filled ${o.filled} at ${o.average}`);
    return `sold ${o.filled} at ${o.average}`;
  });
  await step('an entry carries its stop and target', async () => {
    if (!support.attached) return 'not offered on this market';
    const listed = () => orders.find('test').state.open.filter((x: any) => x.symbol === symbol && x.kind);
    const [o] = await orders.submit([{ account: 'test', symbol, side: 'buy', type: 'market', amount: size, stopLoss: { triggerPrice: round(mid * 0.8) }, takeProfit: { triggerPrice: round(mid * 1.2) } }], user);
    await settle(o);
    assert.equal(o.status, 'filled', o.error);
    for (let i = 0; i < 10 && !listed().length; i++) { await wait(500); await orders.refresh('test'); }
    const exits = listed();
    const { kept } = await orders.cancelAll();
    await orders.refresh('test');
    const still = listed();
    for (const x of still) await orders.cancel(x.exchangeId);
    await orders.submit([{ account: 'test', symbol, side: 'sell', type: 'market', amount: size }], user);
    assert.ok(exits.length, 'no exits were listed');
    assert.equal(kept, exits.length);
    assert.deepEqual(still.map((x: any) => x.exchangeId), exits.map((x: any) => x.exchangeId), 'the exits changed after a halt');
    return `${exits.length} exit order, stop ${exits[0].stopLossPrice}, target ${exits[0].takeProfitPrice}, kept by a halt`;
  });
  await step('immediate or cancel', async () => {
    if (!support.timeInForce.includes('IOC')) return 'not offered on this market';
    const [o] = await orders.submit([{ account: 'test', symbol, side: 'buy', type: 'limit', amount: size, price: round(book.bids[0][0] * 0.9), timeInForce: 'IOC' }], user);
    await settle(o);
    assert.deepEqual([o.status, o.filled], ['canceled', 0]);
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
  await step('sells what the tests bought', async () => {
    const extra = free() - before;
    if (extra * mid < 10) return 'nothing to sell';
    const [o] = await orders.submit([{ account: 'test', symbol, side: 'sell', type: 'market', amount: extra }], user);
    assert.notEqual(o.status, 'rejected', o.error);
  });
  await step('nothing is left behind', async () => {
    await orders.refresh('test');
    const mine = new Set(orders.records.map((r: any) => r.exchangeId));
    assert.equal(orders.find('test').state.open.filter((o: any) => mine.has(o.exchangeId) || o.kind).length, 0);
    return `${base} ${before} before, ${free()} after`;
  });
  await step('the journal reads the exchange: every fill once, with its real fee', async () => {
    const lines = () => fs.readFileSync(path.join(dir, 'journal', 'test.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const mine = orders.records.filter((r: any) => r.filled > 0);
    await wait(3000);
    await engine.rpc.journalRead({ id: 'test', days: 30 });
    const view: any = engine.rpc.journal({ days: 30, scope: 'test' });
    assert.ok(!view.accounts[0].error, view.accounts[0].error);
    const fills = lines().filter((l) => l.kind === 'fill');
    assert.equal(new Set(fills.map((f) => f.id)).size, fills.length, 'a fill is there twice');
    for (const o of mine) {
      const found = fills.filter((f) => f.order === o.exchangeId);
      const filled = found.reduce((sum, f) => sum + f.amount, 0);
      assert.ok(Math.abs(filled - o.filled) < 1e-9, `order of ${o.filled}: the journal has ${filled} in ${found.length} fills`);
    }
    const old = fills.filter((f) => !mine.some((o: any) => o.exchangeId === f.order)).length;
    return `${mine.length} orders matched, ${old} fills from before this run, result $${view.netUsd.toFixed(2)}, fees $${view.feesUsd.toFixed(2)}, ${view.trades} closed trades. ${view.missing.join(' ')}`;
  });
}
await engine.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(failed.length ? `\n${failed.length} failed: ${failed.join(', ')}` : '\nAll passed');
process.exit(failed.length ? 1 : 0);
