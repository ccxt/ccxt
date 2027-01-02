// What a price chart can show, shared by the chart on screen, the alerts on drawings and the AI's tools, so all three read a line the same way.

export type DrawingKind = 'level' | 'zone' | 'trend' | 'channel' | 'fib' | 'plan' | 'vertical' | 'note';

/**
 * Something drawn on a price chart. Times are ms.
 * level: price. zone: price to price2, from time (to time2). trend: (time, price) to (time2, price2), carried on after that.
 * channel: a trend with a parallel line `offset` away in price. fib: retracement of the move from price to price2.
 * plan: a trade idea with an entry (price), stop and target. vertical: a moment. note: a remark at one candle.
 */
export interface Drawing {
  id: string;
  by: 'user' | 'ai';
  kind: DrawingKind;
  price: number;
  price2?: number;
  time?: number;
  time2?: number;
  offset?: number;
  stop?: number;
  target?: number;
  label?: string;
  tone?: 'up' | 'down' | 'accent' | 'muted';
}

export const DRAWING_NAMES: Record<DrawingKind, string> = { level: 'level', zone: 'zone', trend: 'trend line', channel: 'channel', fib: 'Fibonacci retracement', plan: 'trade plan', vertical: 'time marker', note: 'note' };
export const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

/** Why a drawing cannot be drawn, or nothing if it can. */
export function drawingProblem(d: Partial<Drawing>): string | undefined {
  const good = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!d.kind || !(d.kind in DRAWING_NAMES)) return 'Unknown kind of drawing';
  for (const k of ['price', 'price2', 'time', 'time2', 'offset', 'stop', 'target'] as const) if (d[k] !== undefined && !good(d[k])) return `${k} must be a number`;
  if (d.kind !== 'vertical' && !(good(d.price) && d.price! > 0)) return `A ${d.kind} needs a price`;
  if (['zone', 'trend', 'channel', 'fib'].includes(d.kind) && !good(d.price2)) return `A ${d.kind} needs price2`;
  if (d.kind === 'fib' && !(good(d.time) && good(d.time2))) return 'A fib needs time and time2, in ms';
  if (['trend', 'channel'].includes(d.kind) && !(good(d.time) && good(d.time2) && d.time! < d.time2!)) return `A ${d.kind} needs time and a later time2, in ms`;
  if (d.kind === 'channel' && !d.offset) return 'A channel needs an offset, the price distance to its second line';
  if (d.kind === 'plan') {
    if (!good(d.stop) || !good(d.target)) return 'A plan needs a stop and a target';
    if ((d.target! - d.price!) * (d.price! - d.stop!) <= 0) return 'The entry of a plan lies between its stop and its target';
  }
  if (d.kind === 'vertical' && !good(d.time)) return 'A vertical needs a time';
  if (d.kind === 'note' && !(good(d.time) && d.label)) return 'A note needs time and label';
  return undefined;
}

/** A copy with only the known fields, so nothing else is ever stored. */
export function cleanDrawing(d: any, id: string, by: Drawing['by']): Drawing {
  const problem = drawingProblem(d);
  if (problem) throw new Error(problem);
  const out: any = { id, by, kind: d.kind, price: d.kind === 'vertical' ? 0 : d.price };
  for (const k of ['price2', 'time', 'time2', 'offset', 'stop', 'target'] as const) if (d[k] !== undefined) out[k] = d[k];
  if (d.label) out.label = String(d.label).slice(0, 60);
  if (['up', 'down', 'accent', 'muted'].includes(d.tone)) out.tone = d.tone;
  return out;
}

export const trendAt = (d: Drawing, time: number) => d.price + ((d.price2! - d.price) * (time - d.time!)) / (d.time2! - d.time!);

/** The prices a drawing stands for at one moment. A sloped line has a different one every minute. */
export function drawingLines(d: Drawing, time: number): { name: string; price: number }[] {
  switch (d.kind) {
    case 'level': return [{ name: 'level', price: d.price }];
    case 'zone': return [{ name: 'top', price: Math.max(d.price, d.price2!) }, { name: 'bottom', price: Math.min(d.price, d.price2!) }];
    case 'trend': return [{ name: 'line', price: trendAt(d, time) }];
    case 'channel': return [trendAt(d, time), trendAt(d, time) + d.offset!].sort((a, b) => b - a).map((price, i) => ({ name: i ? 'bottom' : 'top', price }));
    // 0 is where the move ended, so 0.618 means that much of it has been given back.
    case 'fib': return FIB.map((f) => ({ name: String(f), price: d.price2! + (d.price - d.price2!) * f }));
    case 'plan': return [{ name: 'entry', price: d.price }, { name: 'stop', price: d.stop! }, { name: 'target', price: d.target! }];
    default: return [];
  }
}

/** A drawing after the user has pulled one of its handles, or all of it, from one spot to another. */
export function dragDrawing(d: Drawing, handle: string | undefined, from: { time: number; price: number }, to: { time: number; price: number }): Drawing {
  const n = { ...d };
  const [dt, dp] = [to.time - from.time, to.price - from.price];
  if (handle === 'a') {
    n.price = to.price;
    if (d.time !== undefined && d.kind !== 'plan') n.time = to.time;
  } else if (handle === 'b') {
    n.price2 = to.price;
    if (d.time2 !== undefined) n.time2 = to.time;
  } else if (handle === 'offset') n.offset = d.offset! + dp;
  else if (handle === 'stop') n.stop = to.price;
  else if (handle === 'target') n.target = to.price;
  else {
    for (const k of ['price', 'price2', 'stop', 'target'] as const) if (d[k] !== undefined && d.kind !== 'vertical') n[k] = d[k]! + dp;
    for (const k of ['time', 'time2'] as const) if (d[k] !== undefined) n[k] = d[k]! + dt;
  }
  if ((n.kind === 'trend' || n.kind === 'channel') && n.time! > n.time2!) [n.time, n.price, n.time2, n.price2] = [n.time2, n.price2!, n.time, n.price];
  return drawingProblem(n) ? d : n;
}

const round = (p: number) => Number(p.toPrecision(7));

/** How a drawing is named in alerts, the chat and the AI's view of the desk. */
export const drawingName = (d: Drawing) => (d.label ? `${DRAWING_NAMES[d.kind]} "${d.label}"` : DRAWING_NAMES[d.kind]);

export function describeDrawing(d: Drawing, now: number) {
  const at = (t?: number) => (t === undefined ? '' : new Date(t).toISOString().slice(0, 16).replace('T', ' '));
  const lines = d.kind === 'fib' ? `from ${round(d.price)} to ${round(d.price2!)}` : drawingLines(d, now).map((l) => (l.name === 'level' ? `at ${round(l.price)}` : `${l.name} ${round(l.price)}`)).join(', ');
  return `${drawingName(d)}${lines ? ` ${lines}${d.kind === 'trend' || d.kind === 'channel' ? ' now' : ''}` : ` at ${at(d.time)}`}`;
}

/** Which line of a drawing the price went through between two readings, if any. */
export function crossed(d: Drawing, before: { time: number; price: number }, now: { time: number; price: number }): { name: string; price: number; up: boolean } | undefined {
  const [was, is] = [drawingLines(d, before.time), drawingLines(d, now.time)];
  const hits = is.map((l, i) => ({ ...l, from: before.price - was[i].price, to: now.price - l.price })).filter((l) => (l.from < 0 && l.to >= 0) || (l.from > 0 && l.to <= 0));
  if (!hits.length) return undefined;
  // A jump can pass several lines at once. The last one passed says the most.
  const last = hits.reduce((a, b) => (Math.abs(b.to) < Math.abs(a.to) ? b : a));
  return { name: last.name, price: last.price, up: last.to >= 0 && last.from < 0 };
}

export type IndicatorKind = 'sma' | 'ema' | 'bollinger' | 'vwap' | 'rsi' | 'macd' | 'stochastic' | 'atr';
export interface Indicator { kind: IndicatorKind; period?: number }
/** `pane` indicators get their own strip below the price. */
export const INDICATORS: Record<IndicatorKind, { name: string; about: string; period?: number; pane?: boolean }> = {
  sma: { name: 'SMA', about: 'Simple moving average', period: 50 },
  ema: { name: 'EMA', about: 'Exponential moving average', period: 20 },
  bollinger: { name: 'Bollinger', about: 'Average with bands 2 deviations away', period: 20 },
  vwap: { name: 'VWAP', about: 'Average price by volume, since midnight UTC' },
  rsi: { name: 'RSI', about: 'Relative strength, 0 to 100', period: 14, pane: true },
  macd: { name: 'MACD', about: 'Gap between 12 and 26 averages', pane: true },
  stochastic: { name: 'Stochastic', about: 'Close within the recent range', period: 14, pane: true },
  atr: { name: 'ATR', about: 'Average candle range', period: 14, pane: true },
};
export const indicatorName = (i: Indicator) => `${INDICATORS[i.kind].name}${i.period ?? INDICATORS[i.kind].period ? ` ${i.period ?? INDICATORS[i.kind].period}` : ''}`;

export type ChartStyle = 'candles' | 'bars' | 'line' | 'area' | 'heikin';
export const CHART_STYLES: Record<ChartStyle, string> = { candles: 'Candles', bars: 'Bars', line: 'Line', area: 'Area', heikin: 'Heikin Ashi' };
export type ChartScale = 'normal' | 'log' | 'percent';

type Row = number[]; // time, open, high, low, close, volume
type Values = (number | undefined)[];

const smaOf = (a: Values, n: number): Values => {
  let sum = 0;
  let seen = 0;
  return a.map((v, i) => {
    if (v !== undefined) { sum += v; seen++; }
    const old = i >= n ? a[i - n] : undefined;
    if (old !== undefined) { sum -= old; seen--; }
    return seen === n ? sum / n : undefined;
  });
};
/** Starts from a simple average, then weights new values more. `weight` 1/n gives Wilder's smoothing. */
const emaOf = (a: Values, n: number, weight = 2 / (n + 1)): Values => {
  const first = a.findIndex((v) => v !== undefined);
  let e: number | undefined;
  return a.map((v, i) => {
    if (first < 0 || i < first + n - 1) return undefined;
    if (e === undefined) e = a.slice(first, first + n).reduce((s: number, x) => s + x!, 0) / n;
    else e = v! * weight + e * (1 - weight);
    return e;
  });
};

/** The lines of one indicator, one value per candle. */
export function computeIndicator(i: Indicator, rows: Row[]): { name: string; values: Values }[] {
  const n = i.period ?? INDICATORS[i.kind].period ?? 0;
  const close = rows.map((r) => r[4]);
  const extreme = (at: number, pick: (...v: number[]) => number, field: number) => pick(...rows.slice(at - n + 1, at + 1).map((r) => r[field]));
  switch (i.kind) {
    case 'sma': return [{ name: 'average', values: smaOf(close, n) }];
    case 'ema': return [{ name: 'average', values: emaOf(close, n) }];
    case 'bollinger': {
      const mid = smaOf(close, n);
      const off = mid.map((m, at) => (m === undefined ? undefined : 2 * Math.sqrt(close.slice(at - n + 1, at + 1).reduce((s, v) => s + (v - m) ** 2, 0) / n)));
      return [{ name: 'middle', values: mid }, { name: 'upper', values: mid.map((m, at) => (m === undefined ? undefined : m + off[at]!)) }, { name: 'lower', values: mid.map((m, at) => (m === undefined ? undefined : m - off[at]!)) }];
    }
    case 'vwap': {
      let [day, cost, volume] = [-1, 0, 0];
      return [{ name: 'average', values: rows.map((r) => {
        const today = Math.floor(r[0] / 86_400_000);
        if (today !== day) [day, cost, volume] = [today, 0, 0];
        cost += ((r[2] + r[3] + r[4]) / 3) * (r[5] ?? 0);
        volume += r[5] ?? 0;
        return volume ? cost / volume : undefined;
      }) }];
    }
    case 'rsi': {
      const change = close.map((c, at) => (at ? c - close[at - 1] : undefined));
      const gain = emaOf(change.map((c) => (c === undefined ? undefined : Math.max(c, 0))), n, 1 / n);
      const loss = emaOf(change.map((c) => (c === undefined ? undefined : Math.max(-c, 0))), n, 1 / n);
      return [{ name: 'rsi', values: gain.map((g, at) => (g === undefined ? undefined : loss[at] === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / loss[at]!))) }];
    }
    case 'macd': {
      const [fast, slow] = [emaOf(close, 12), emaOf(close, 26)];
      const line = slow.map((s, at) => (s === undefined ? undefined : fast[at]! - s));
      const signal = emaOf(line, 9);
      return [{ name: 'macd', values: line }, { name: 'signal', values: signal }, { name: 'histogram', values: signal.map((s, at) => (s === undefined ? undefined : line[at]! - s)) }];
    }
    case 'stochastic': {
      const k = rows.map((r, at) => {
        if (at < n - 1) return undefined;
        const [low, high] = [extreme(at, Math.min, 3), extreme(at, Math.max, 2)];
        return high === low ? 50 : ((r[4] - low) / (high - low)) * 100;
      });
      return [{ name: 'k', values: k }, { name: 'd', values: smaOf(k, 3) }];
    }
    case 'atr': return [{ name: 'atr', values: emaOf(rows.map((r, at) => (at ? Math.max(r[2] - r[3], Math.abs(r[2] - rows[at - 1][4]), Math.abs(r[3] - rows[at - 1][4])) : undefined)), n, 1 / n) }];
  }
}

export function heikin(rows: Row[]): Row[] {
  let last: Row | undefined;
  return rows.map(([t, o, h, l, c, v]) => {
    const close = (o + h + l + c) / 4;
    const open = last ? (last[1] + last[4]) / 2 : (o + c) / 2;
    return (last = [t, open, Math.max(h, open, close), Math.min(l, open, close), close, v]);
  });
}

/** What the user sees on one chart right now. The interface reports it, and the AI reads it with each message. */
export interface ChartView {
  from: number;
  to: number;
  low: number;
  high: number;
  /** The drawing the user has selected. */
  selected?: string;
}

/** Settings of a chart window. The user changes them with the chart's buttons, the AI with chart_set. */
export interface ChartProps {
  exchange: string;
  symbol: string;
  timeframe?: string;
  style?: ChartStyle;
  scale?: ChartScale;
  indicators?: Indicator[];
  /** The AI gets a turn when the user has changed the drawings. */
  follow?: boolean;
  /** A stretch of time to move to once. */
  focus?: { from: number; to: number; at: number };
}

const LENGTHS: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000, M: 2_592_000_000, y: 31_536_000_000 };
export const timeframeMs = (t: string) => Number(t.slice(0, -1)) * (LENGTHS[t.slice(-1)] ?? 60_000);

export function cleanChartProps(raw: any): Partial<ChartProps> {
  const out: Partial<ChartProps> = {};
  if (raw.timeframe !== undefined) {
    if (!/^\d{1,3}[smhdwMy]$/.test(raw.timeframe)) throw new Error('A timeframe looks like 15m, 4h or 1d');
    out.timeframe = raw.timeframe;
  }
  if (raw.style !== undefined && raw.style in CHART_STYLES) out.style = raw.style;
  if (['normal', 'log', 'percent'].includes(raw.scale)) out.scale = raw.scale;
  if (raw.follow !== undefined) out.follow = Boolean(raw.follow);
  if (Array.isArray(raw.indicators)) {
    const seen = new Set<string>();
    out.indicators = raw.indicators.filter((i: any) => i?.kind in INDICATORS).map((i: any): Indicator => {
      const base = INDICATORS[i.kind as IndicatorKind].period;
      return base ? { kind: i.kind, period: Math.max(2, Math.min(400, Math.round(Number(i.period) || base))) } : { kind: i.kind };
    }).filter((i: Indicator) => !seen.has(indicatorName(i)) && seen.add(indicatorName(i))).slice(0, 8);
  }
  return out;
}
