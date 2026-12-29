export interface Compared {
  from: number;
  to: number;
  bars: number;
  series: { label: string; changePct: number; points: [number, number][] }[];
  /** Each later series against the first. */
  pairs: { label: string; against: string; correlation: number; reading: string; lead?: string }[];
  warnings: string[];
}

const correlation = (a: number[], b: number[]) => {
  const n = a.length;
  const [ma, mb] = [a, b].map((v) => v.reduce((s, x) => s + x, 0) / n);
  let [ab, aa, bb] = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
};

/**
 * Puts markets of any price on one scale (100 at the start) and measures how closely their moves match.
 * Correlation is of the change from candle to candle: two prices that both drift up look related when they are not.
 */
export function compare(inputs: { label: string; candles: number[][] }[], maxLag = 6): Compared {
  const closes = inputs.map((s) => new Map(s.candles.map((c) => [c[0], c[4]])));
  const times = [...closes[0].keys()].filter((t) => closes.every((m) => m.get(t)! > 0)).sort((a, b) => a - b);
  if (times.length < 20) throw new Error(`These markets only share ${times.length} candles. Try a longer timeframe or another exchange.`);
  const moves = closes.map((m) => times.slice(1).map((t, i) => Math.log(m.get(t)! / m.get(times[i])!)));
  const n = times.length - 1;
  const warnings = inputs.flatMap((s, i) => (moves[i].some((r) => Math.abs(r) > 0.7) ? [`${s.label} jumps by more than half in one candle. That may be a split or a new contract size, not a real move.`] : []));
  const pairs = inputs.slice(1).map((s, k) => {
    const [a, b] = [moves[0], moves[k + 1]];
    const now = correlation(a, b);
    const noise = 2 / Math.sqrt(n);
    const strength = Math.abs(now) < noise ? 'no measurable link' : Math.abs(now) < 0.3 ? 'a weak link' : Math.abs(now) < 0.6 ? 'a moderate link' : 'a strong link';
    // Several lags are tried, so a lead must clear a higher bar than one test would, and beat the same-candle link.
    let best = { lag: 0, value: 0 };
    for (let lag = 1; lag <= maxLag && lag < n - 20; lag++) {
      for (const [value, sign] of [[correlation(a.slice(0, n - lag), b.slice(lag)), 1], [correlation(b.slice(0, n - lag), a.slice(lag)), -1]]) if (Math.abs(value) > Math.abs(best.value)) best = { lag: lag * sign, value };
    }
    const leads = Math.abs(best.value) > 3.3 / Math.sqrt(n) && Math.abs(best.value) > Math.abs(now);
    return {
      label: s.label, against: inputs[0].label, correlation: now, reading: `${strength}${Math.abs(now) >= noise && now < 0 ? ', in opposite directions' : ''}`,
      ...(leads && { lead: `${best.lag > 0 ? inputs[0].label : s.label} moves ${Math.abs(best.lag)} candle${Math.abs(best.lag) > 1 ? 's' : ''} earlier (${best.value.toFixed(2)})` }),
    };
  });
  return {
    from: times[0], to: times[n], bars: times.length, pairs, warnings,
    series: inputs.map((s, i) => {
      const first = closes[i].get(times[0])!;
      return { label: s.label, changePct: (closes[i].get(times[n])! / first - 1) * 100, points: times.map((t) => [t, (closes[i].get(t)! / first) * 100]) };
    }),
  };
}
