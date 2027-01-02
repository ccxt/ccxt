import type { OrderIntent, Side } from '../shared/types';

/** One condition a simulated order waits for. Paper accounts and backtests share this, so both read a stop the same way. */
export interface Wait {
  what: 'trigger' | 'stop' | 'target' | 'trail';
  above: boolean;
  price?: number;
  /** Limit price of the order it sends. Without one the order goes at market. */
  limit?: number;
  percent?: number;
  distance?: number;
  /** A trailing stop that only starts from this price. */
  from?: number;
  /** Best price since a trailing stop started. */
  best?: number;
}

export function waitsOf(o: OrderIntent, now: number): Wait[] {
  const limit = o.type === 'limit' ? o.price : undefined;
  const sell = o.side === 'sell';
  const waits: Wait[] = [];
  if (o.triggerPrice !== undefined) waits.push({ what: 'trigger', price: o.triggerPrice, above: o.triggerDirection ? o.triggerDirection === 'above' : o.triggerPrice > now, limit });
  if (o.stopLossPrice !== undefined) waits.push({ what: 'stop', price: o.stopLossPrice, above: !sell, limit });
  if (o.takeProfitPrice !== undefined) waits.push({ what: 'target', price: o.takeProfitPrice, above: sell, limit });
  if (o.trailingPercent !== undefined || o.trailingAmount !== undefined) waits.push({ what: 'trail', above: !sell, percent: o.trailingPercent, distance: o.trailingAmount, from: o.trailingTriggerPrice, best: o.trailingTriggerPrice === undefined ? now : undefined, limit });
  return waits;
}

/** The exits attached to an entry, as one order where the first to fire cancels the other. */
export function exitWaits(o: OrderIntent): { side: Side; waits: Wait[] } | undefined {
  if (!o.stopLoss && !o.takeProfit) return undefined;
  const long = o.side === 'buy';
  return {
    side: long ? 'sell' : 'buy',
    waits: [
      ...(o.stopLoss ? [{ what: 'stop' as const, price: o.stopLoss.triggerPrice, limit: o.stopLoss.price, above: !long }] : []),
      ...(o.takeProfit ? [{ what: 'target' as const, price: o.takeProfit.triggerPrice, limit: o.takeProfit.price, above: long }] : []),
    ],
  };
}

/** Where a wait would fire right now. */
export function levelOf(w: Wait): number | undefined {
  if (w.what !== 'trail') return w.price;
  if (w.best === undefined) return undefined;
  const gap = w.percent !== undefined ? (w.best * w.percent) / 100 : w.distance!;
  return w.above ? w.best + gap : w.best - gap;
}

/**
 * Whether the market, having moved between low and high, set one of these off. Inside one candle the order of prices is
 * unknown, so a stop is taken before a target, and a trailing stop is tested before the candle can improve it.
 */
export function fired(waits: Wait[], low: number, high: number): Wait | undefined {
  const reached = (above: boolean, price: number) => (above ? high >= price : low <= price);
  const order = { stop: 0, trail: 1, trigger: 2, target: 3 };
  for (const w of [...waits].sort((a, b) => order[a.what] - order[b.what])) {
    const level = levelOf(w);
    if (level !== undefined && reached(w.above, level)) return w;
    if (w.what !== 'trail') continue;
    // A sell trail starts and improves on the way up, a buy trail on the way down.
    if (w.best === undefined) {
      if (reached(!w.above, w.from!)) w.best = w.above ? Math.min(w.from!, low) : Math.max(w.from!, high);
    } else w.best = w.above ? Math.min(w.best, low) : Math.max(w.best, high);
  }
  return undefined;
}
