import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { judge, luckOf, neighbours, randomTiming, type Findings } from '../src/engine/stress';
import { wholeApp } from './fake-exchange';

const open: { close(): unknown }[] = [];
after(() => Promise.all(open.map((o) => o.close())));
const HOUR = 3_600_000;
function dice(seed: number) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const normal = (r: () => number) => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
const trace = (held: number[], moves: number[]) => ({ held: new Map([['a', held]]), moves: new Map([['a', moves]]) });
/** On for a while, off for a while. */
const rhythm = (r: () => number, size: number) => { const out: number[] = []; while (out.length < size) { const on = r() < 0.4 ? 1 : 0; for (let k = 5 + Math.floor(r() * 20); k > 0; k--) out.push(on); } return out.slice(0, size); };

test('random timing: strategies without skill pass about as often as they should, also in a rising market', () => {
  const r = dice(11);
  let passed = 0;
  for (let i = 0; i < 300; i++) {
    const moves = Array.from({ length: 600 }, () => 0.0015 + normal(r) * 0.01);
    if (randomTiming(trace(rhythm(r, 600), moves))!.chance <= 0.05) passed++;
  }
  assert.ok(passed >= 4 && passed <= 30, `${passed} of 300 passed at 5%`);
  const moves = Array.from({ length: 600 }, () => 0.002 + normal(r) * 0.01);
  assert.ok(randomTiming(trace(Array(600).fill(1), moves))!.chance > 0.9, 'always holding is not timing');
  const held = rhythm(r, 600);
  const seen = randomTiming(trace(held, held.map((h) => (h ? 0.004 : 0) + normal(r) * 0.01)))!;
  assert.ok(seen.chance < 0.01, `a real edge is seen: ${JSON.stringify(seen)}`);
});

test('the more versions were tried, the more a good result looks like luck', () => {
  assert.ok(luckOf(0.03, 1) < 0.05);
  assert.ok(luckOf(0.03, 40) > 0.6);
  // The best of 40 strategies without skill nearly always looks good on its own, and is caught by the count.
  const r = dice(5);
  let fooled = 0;
  let caught = 0;
  for (let i = 0; i < 40; i++) {
    const moves = Array.from({ length: 400 }, () => normal(r) * 0.01);
    const best = Math.min(...Array.from({ length: 40 }, () => randomTiming(trace(rhythm(r, 400), moves), 1000, r)!.chance));
    if (best <= 0.05) fooled++;
    if (luckOf(best, 40) > 0.05) caught++;
  }
  assert.ok(fooled > 25 && caught > 33, `${fooled} looked good alone, ${caught} caught`);
});

test('nearby settings and the verdict', () => {
  assert.deepEqual(neighbours({ fast: 3, stop: 0.05, name: 'x', off: 0 }).map((n) => [n.name, n.value]), [['fast', 2], ['fast', 4], ['stop', 0.04], ['stop', 0.06]]);
  const s = (returnPct: number, trades = 50) => ({ returnPct, trades, holdPct: 5, maxDrawdownPct: 3, sharpe: 1, winRatePct: 50, profitFactor: 1.2, feesUsd: 1 });
  const good: Findings = { base: s(20), parts: [4, 5, 6, 5], timing: { asGood: 3, rounds: 1000, chance: 0.004 }, tries: 2, market: 'BTC/USDT', costs: { result: s(9), text: 'more' }, nearby: [{ name: 'a', value: 1, returnPct: 3 }, { name: 'a', value: 2, returnPct: 5 }], earlier: s(8), skipped: [] };
  assert.equal(judge(good).verdict, 'holds');
  assert.equal(judge({ ...good, tries: 200 }).verdict, 'luck');
  assert.equal(judge({ ...good, costs: { result: s(-2), text: 'more' } }).verdict, 'weak');
  assert.equal(judge({ ...good, base: s(20, 6) }).verdict, 'unclear');
  assert.equal(judge({ ...good, base: s(-1) }).verdict, 'lost');
  assert.equal(judge({ ...good, base: { ...s(3) } }).checks.at(-1)!.ok, undefined, 'less than holding is information, not a failure');
});

test('in the app: a strategy with an edge passes, one without is caught, and versions are counted', async () => {
  const app = await wholeApp(open, {}, false);
  const r = dice(3);
  const end = Math.floor(Date.now() / HOUR) * HOUR;
  // Momentum lasts here: the last move says something about the next. Both strategies see the same market.
  let drift = 0;
  let p = 100;
  const rows = Array.from({ length: 6000 }, (_, i) => { drift = 0.85 * drift + normal(r) * 0.0012; const o = p; p *= Math.exp(drift + normal(r) * 0.002); return [end - (6000 - i) * HOUR, o, Math.max(o, p) * 1.0005, Math.min(o, p) * 0.9995, p, 1]; });
  Object.assign(app.engine.markets, {
    exchange: async () => ({ parseTimeframe: () => 3600 }),
    history: async (_: string, __: string, ___: string, from: number, to: number) => rows.filter((x) => x[0] >= from && x[0] + HOUR <= to),
    read: async (i: any) => (i.kind === 'candles' ? rows.slice(-200) : { bids: [[99.9, 1000]], asks: [[100, 1000]] }),
  });
  const spec = (code: string, params: any) => ({ deskId: app.engine.snapshot().desks[0].id, name: 'S', description: '', inputs: [{ id: 'c', kind: 'candles', exchange: 'okx', symbol: 'BTC/USDT', timeframe: '1h', limit: 60 }], accounts: ['Demo'], everySeconds: 60, params, code });
  const trade = (signal: string) => `function onTick(ctx) { const c = closes(ctx.data.c), a = ctx.accounts.Demo, q = a.balances.BTC ? a.balances.BTC.total : 0; if (c.length < 30) return; const want = ${signal}; if (want && !q) return { orders: [{ account: 'Demo', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: a.balances.USDT.free * 0.9 / c.at(-1) }] }; if (!want && q) return { orders: [{ account: 'Demo', symbol: 'BTC/USDT', side: 'sell', type: 'market', amount: q }] }; }`;
  const edge = await app.engine.strategies.save(spec(trade('c.at(-1) > c.at(-1 - ctx.params.look) * ctx.params.gap'), { look: 6, gap: 1.004 }) as any);
  let other = 0;
  const events: number[] = [];
  const beat = setInterval(() => { events.push(Date.now()); other++; }, 5);
  const good = await app.engine.strategies.stress(edge.id, { days: 120 });
  clearInterval(beat);
  assert.ok(['holds', 'weak'].includes(good.verdict), JSON.stringify(good, null, 1));
  assert.ok(good.luckPct! < 5, String(good.luckPct));
  assert.equal(good.tries, 1);
  assert.equal(good.checks.length, 7);
  const gaps = events.slice(1).map((t, i) => t - events[i]);
  assert.ok(other > 5 && Math.max(...gaps) < 1500, `the rest of the app kept running, longest wait ${Math.max(...gaps)} ms`);
  const coin = await app.engine.strategies.save({ ...spec(trade('Math.floor(ctx.now / 3600000 / ctx.params.every) % 2 === 0'), { every: 7 }) } as any);
  const bad = await app.engine.strategies.stress(coin.id, { days: 120 });
  assert.ok(['luck', 'lost', 'unclear'].includes(bad.verdict), JSON.stringify(bad, null, 1));
  assert.equal(bad.tries, 2);
  assert.equal((await app.engine.strategies.stress(coin.id, { days: 120 })).tries, 2, 'the same version is counted once');
  assert.equal(app.engine.strategies.get(coin.id).stress!.verdict, bad.verdict);
});
