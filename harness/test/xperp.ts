// Trades the smallest X-Perp on an OKX Europe demo account and lets the total-loss stop close it. An account that OKX offers
// no contracts gets the same with $12 of Bitcoin on spot.
// Run with: MYOKX_APIKEY=... MYOKX_SECRET=... MYOKX_PASSWORD=... npm run test:xperp. It never uses real money.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine, LIVE_LIMITS } from '../src/engine/engine';

const secrets = { apiKey: process.env.MYOKX_APIKEY!, secret: process.env.MYOKX_SECRET!, password: process.env.MYOKX_PASSWORD! };
assert.ok(secrets.apiKey && secrets.secret && secrets.password, 'Set the three MYOKX_ variables');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-xperp-'));
const engine = new Engine(dir, {}, path.resolve('playbooks'), (e, p: any) => e === 'notice' && console.log(`note  ${p.title}: ${p.text}`));
const { orders, markets } = engine;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const user = { kind: 'user' as const, label: 'You' };
const account = { id: 'x', name: 'Demo', exchange: 'myokx', env: 'sandbox' as const, limits: { ...LIVE_LIMITS, maxDailyLossUsd: 1e9 } };
let opened = false;
let symbol = '';
let failed = false;
const at = () => orders.find('x');
const coins = () => at().state!.balances.find((b) => b.asset === 'BTC')?.total ?? 0;
let before = 0;
const mine = () => at().state!.positions.filter((p) => p.symbol === symbol);
try {
  const view: any = await engine.rpc.saveAccount({ account, secrets });
  assert.ok(!view.error, view.error);
  const ex = await (at().broker as any).client();
  const offered = (await ex.privateGetAccountInstruments({ instType: 'FUTURES' })).data.map((i: any) => i.instId);
  const perp: any = Object.values(ex.markets).find((x: any) => x.info?.ruleType === 'xperp' && x.base === 'BTC' && offered.includes(x.id));
  const m = perp ?? ex.markets['BTC/USDC'];
  if (!perp) console.log('note  OKX offers this account no contracts, so this uses spot');
  symbol = m.symbol;
  const [config] = (await ex.privateGetAccountConfig()).data;
  console.log(`ok    connected: $${view.equityUsd.toFixed(2)}, ${view.positions.length} positions, account mode ${config.acctLv}, ${config.posMode}`);
  assert.equal(view.positions.length, 0, 'the account already has positions, and the stop would close them');
  // The app reads live prices, whose contract may end on another day than the demo's. The demo's own book is used here.
  const book = await ex.fetchOrderBook(symbol, 50);
  const read = markets.read.bind(markets);
  Object.assign(markets, { market: async (_: string, s: string) => ex.market(s), age: () => 0, read: (spec: any) => (spec.symbol === symbol ? Promise.resolve({ bids: book.bids, asks: book.asks, time: Date.now() }) : read(spec)) });
  const exchange = markets.exchange.bind(markets);
  Object.assign(markets, { exchange: async (id: string) => (id === 'myokx' ? ex : exchange(id)) });
  const amount = perp ? m.limits.amount.min : Number((12 / book.asks[0][0]).toFixed(6));
  console.log(`ok    ${symbol}: smallest order ${amount} contracts, $${(amount * (m.contractSize ?? 1) * book.asks[0][0]).toFixed(2)}, highest leverage ${(await markets.support('myokx', symbol)).maxLeverage}x`);
  before = coins();
  const start = Object.fromEntries(at().state!.balances.map((b) => [b.asset, b.total]));
  const buy = async () => {
    opened = true;
    const [o] = await orders.submit([{ account: 'x', symbol, side: 'buy', type: 'market', amount, ...(perp && { leverage: 3 }) }], user);
    assert.notEqual(o.status, 'rejected', o.error);
    await wait(1500);
    await orders.refresh('x');
    if (perp) assert.equal(mine().length, 1, 'the position is not listed');
    else assert.ok(coins() > before, 'the coins are not in the balance');
  };
  await buy();
  const p = mine()[0] ?? { amount: coins() - before, entry: orders.records.at(-1)!.average, unrealizedUsd: 0 };
  const first = (await ex.fetchBalance()).info.data[0];
  await orders.refresh('x');
  const sum = first.details.reduce((s: number, d: any) => s + Number(d.eqUsd), 0);
  console.log(`ok    holds ${p.amount} at ${p.entry}, ${p.leverage}x, ${p.marginMode}, open result $${p.unrealizedUsd.toFixed(4)}. Settling currency: ${JSON.stringify(first.details.filter((d: any) => d.ccy === m.settle || Number(d.upl)).map((d: any) => ({ ccy: d.ccy, eq: d.eq, cashBal: d.cashBal, upl: d.upl, isoUpl: d.isoUpl })))}`);
  console.log(`ok    value in the app $${at().view!.equityUsd.toFixed(2)}, at OKX $${sum.toFixed(2)}`);
  await orders.submit([{ account: 'x', symbol, side: 'sell', type: 'market', amount: perp ? amount : Math.min(amount, coins() - before), ...(perp && { reduceOnly: true }) }], user);
  await wait(1500);
  await orders.refresh('x');
  assert.equal(mine().length, 0, 'still open');
  console.log('ok    closed by hand');
  await buy();
  const equity = at().view!.equityUsd;
  // As if the account had started $100 higher, with a limit of $50.
  orders.updateLimits('x', { ...at().config.limits, totalLossUsd: 50, lossCount: { from: equity + 100, since: orders.records.at(-1)!.time, held: start } });
  for (let i = 0; i < 30 && !at().config.limits.lossCount?.hit?.done; i++) { await orders.refresh('x'); await wait(1000); }
  assert.ok(at().config.limits.lossCount?.hit?.done, 'the stop did not finish');
  assert.equal(mine().length, 0);
  console.log(`      BTC before ${before}, after ${coins()}`);
  if (!perp) assert.ok(coins() >= before - 1e-7 && coins() < before + amount / 2, 'the coins were not sold, or too many were');
  await assert.rejects(orders.submit([{ account: 'x', symbol, side: 'buy', type: 'market', amount }], user), /total-loss stop/);
  console.log('ok    the total-loss stop closed it and refuses the next order');
} catch (e: any) {
  failed = true;
  console.log(`FAIL  ${Object.values(secrets).reduce((t, s) => t.split(s).join('[hidden]'), String(e.stack)).slice(0, 900)}`);
} finally {
  if (opened && symbol.includes(':')) {
    const ex = await (at().broker as any).client();
    for (const p of (await ex.fetchPositions([symbol])).filter((x: any) => Number(x.contracts))) await ex.createOrder(symbol, 'market', p.side === 'short' ? 'buy' : 'sell', p.contracts, undefined, { reduceOnly: true });
    await wait(1000);
    console.log(`      left open: ${(await ex.fetchPositions([symbol])).filter((x: any) => Number(x.contracts)).length}`);
  }
  await engine.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
