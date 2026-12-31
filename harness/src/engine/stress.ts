import type { BacktestStats, StressCheck, StressResult } from '../shared/types';

/** What a backtest held during each candle, as a share of the account, and how each price moved. */
export interface Trace { held: Map<string, number[]>; moves: Map<string, number[]> }

/** Fewer closed trades than this say nothing either way. */
export const ENOUGH = 20;

/**
 * Keeps the strategy's trades exactly as they are, with their sizes, lengths and rhythm, and moves them all to another
 * moment. If random moments do as well, the timing had no value. A long-only strategy in a rising market passes no
 * better than its share of the rise, because the moved trades get that share too.
 */
export function randomTiming(trace: Trace, rounds = 1000, random = Math.random) {
  const pairs = [...trace.held].map(([k, held]) => ({ held, moves: trace.moves.get(k)! })).filter((p) => p.held.some(Boolean));
  const n = pairs[0]?.held.length ?? 0;
  if (n < 30) return undefined;
  const total = (shift: number) => {
    let sum = 0;
    for (const { held, moves } of pairs) for (let i = 0; i < n; i++) if (held[i]) sum += held[i] * moves[(i + shift) % n];
    return sum;
  };
  const real = total(0);
  // A move by less than one holding is still the same trade, so those are no comparison.
  const on = pairs.reduce((s, p) => s + p.held.filter(Boolean).length, 0);
  const starts = pairs.reduce((s, p) => s + p.held.filter((h, i) => h && !p.held[i - 1]).length, 0);
  const least = Math.max(1, Math.min(Math.ceil(on / starts), Math.floor(n / 20)));
  const room = n - 2 * least + 1;
  const shifts = room <= rounds ? Array.from({ length: room }, (_, i) => least + i) : Array.from({ length: rounds }, () => least + Math.floor(random() * room));
  const asGood = shifts.filter((s) => total(s) >= real - 1e-12).length;
  return { asGood, rounds: shifts.length, chance: (asGood + 1) / (shifts.length + 1) };
}

/** The chance that the best of so many attempts looks this good when none of them is any good. */
export const luckOf = (chance: number, tries: number) => 1 - (1 - chance) ** Math.max(1, tries);

/** Settings close to the chosen ones: each number 20% lower and higher, whole numbers by at least one. */
export function neighbours(params: Record<string, unknown>, most = 4) {
  const out: { name: string; value: number; params: Record<string, unknown> }[] = [];
  for (const [name, v] of Object.entries(params).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v !== 0).slice(0, most) as [string, number][]) {
    for (const f of [0.8, 1.2]) {
      const value = Number.isInteger(v) ? v + Math.sign(f - 1) * Math.max(1, Math.round(Math.abs(v) * 0.2)) : Number((v * f).toPrecision(6));
      if (value !== 0) out.push({ name, value, params: { ...params, [name]: value } });
    }
  }
  return out;
}

const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
const share = (v: number) => (v < 0.01 ? 'under 1%' : v > 0.99 ? 'over 99%' : `about ${Math.round(v * 100)}%`);

export interface Findings {
  base: BacktestStats;
  /** Returns of the four quarters of the period, in order. */
  parts: number[];
  timing?: ReturnType<typeof randomTiming>;
  tries: number;
  market: string;
  costs?: { result: BacktestStats; text: string };
  nearby: { name: string; value: number; returnPct: number }[];
  earlier?: BacktestStats;
  skipped: string[];
}

/** Turns the runs into a verdict a person can act on. */
export function judge(f: Findings): Pick<StressResult, 'verdict' | 'headline' | 'luckPct' | 'checks'> {
  const { base, timing, tries } = f;
  const luck = timing && luckOf(timing.chance, tries);
  const checks: StressCheck[] = [];
  checks.push({ name: 'Enough trades', ok: base.trades >= ENOUGH, text: `${base.trades} closed ${base.trades === 1 ? 'trade' : 'trades'}. ${base.trades >= ENOUGH ? 'Enough for a first judgement.' : `At least ${ENOUGH} are needed. Test a longer period.`}` });
  if (luck !== undefined) checks.push({ name: 'Better than random timing', ok: luck <= 0.05, text: `The same trades at other moments did as well in ${timing!.asGood.toLocaleString('en-US')} of ${timing!.rounds.toLocaleString('en-US')} rounds. ${tries === 1 ? 'One version was' : `${tries} versions were`} tested on ${f.market}, so a result this good comes from luck alone in ${share(luck)} of cases.` });
  if (f.parts.length) {
    const good = f.parts.filter((p) => p > 0).length;
    checks.push({ name: 'Works all along', ok: good >= 3, text: `Made money in ${good} of 4 parts of the period (${f.parts.map(pct).join(', ')}).` });
  }
  if (f.earlier) checks.push({ name: 'Works in the time before', ok: f.earlier.trades ? f.earlier.returnPct > 0 : undefined, text: f.earlier.trades ? `${pct(f.earlier.returnPct)} in the same length of time before this period, with ${f.earlier.trades} trades.` : 'No trades in the time before this period.' });
  if (f.costs) checks.push({ name: 'Survives higher costs', ok: f.costs.result.returnPct > 0, text: `${pct(f.costs.result.returnPct)} with ${f.costs.text}, instead of ${pct(base.returnPct)}.` });
  if (f.nearby.length) {
    const good = f.nearby.filter((n) => n.returnPct > 0).length;
    const worst = f.nearby.reduce((a, b) => (b.returnPct < a.returnPct ? b : a));
    checks.push({ name: 'Works with nearby settings', ok: good >= f.nearby.length * 0.7, text: `Made money with ${good} of ${f.nearby.length} slightly different settings. The worst was ${worst.name} ${worst.value}: ${pct(worst.returnPct)}.` });
  }
  checks.push({ name: 'Compared with holding', ok: base.returnPct > base.holdPct ? true : undefined, text: `The strategy made ${pct(base.returnPct)}, simply holding made ${pct(base.holdPct)}.` });
  const weak = checks.filter((c) => c.ok === false);
  const say = (verdict: StressResult['verdict'], headline: string) => ({ verdict, headline, luckPct: luck === undefined ? undefined : luck * 100, checks });
  if (base.returnPct <= 0) return say('lost', 'It lost money in this test, so there is nothing to protect from luck.');
  if (base.trades < ENOUGH || luck === undefined) return say('unclear', 'Too few trades to tell skill from luck.');
  if (luck > 0.2) return say('luck', 'This good result could well be luck.');
  if (weak.length) return say('weak', `Probably not only luck, but it has ${weak.length === 1 ? 'a weak spot' : `${weak.length} weak spots`}.`);
  return say('holds', 'It passed every check. Run it on paper before trusting it with money.');
}
