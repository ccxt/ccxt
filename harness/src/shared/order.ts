import type { Exit, OrderIntent } from './types';

const n = (v: number) => String(Number(v.toPrecision(8)));

/** Reads an order written by the AI, a strategy or a panel. Unknown fields are dropped, so nothing reaches an exchange unseen. */
export function readIntent(raw: any, fallbackReason = ''): OrderIntent {
  const num = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v));
  const exit = (v: any): Exit | undefined => (v === undefined || v === null ? undefined : typeof v === 'object' ? { triggerPrice: Number(v.triggerPrice), price: num(v.price) } : { triggerPrice: Number(v) });
  const oneOf = <T extends string>(v: unknown, field: string, ...allowed: T[]): T | undefined => {
    if (v === undefined || v === null) return undefined;
    if (!allowed.includes(v as T)) throw new Error(`${field} must be ${allowed.join(' or ')}, not "${v}"`);
    return v as T;
  };
  const intent: OrderIntent = {
    account: String(raw.account ?? ''),
    symbol: String(raw.symbol ?? ''),
    side: oneOf(raw.side, 'side', 'buy', 'sell') ?? 'buy',
    type: oneOf(raw.type, 'type', 'market', 'limit') ?? 'market',
    amount: Number(raw.amount),
    price: num(raw.price),
    reduceOnly: Boolean(raw.reduceOnly) || undefined,
    postOnly: Boolean(raw.postOnly) || undefined,
    triggerPrice: num(raw.triggerPrice),
    triggerDirection: oneOf(raw.triggerDirection, 'triggerDirection', 'above', 'below'),
    stopLossPrice: num(raw.stopLossPrice),
    takeProfitPrice: num(raw.takeProfitPrice),
    trailingPercent: num(raw.trailingPercent),
    trailingAmount: num(raw.trailingAmount),
    trailingTriggerPrice: num(raw.trailingTriggerPrice),
    stopLoss: exit(raw.stopLoss),
    takeProfit: exit(raw.takeProfit),
    timeInForce: oneOf(raw.timeInForce, 'timeInForce', 'GTC', 'IOC', 'FOK', 'GTD'),
    expiresAt: num(raw.expiresAt),
    icebergAmount: num(raw.icebergAmount),
    leverage: num(raw.leverage),
    marginMode: oneOf(raw.marginMode, 'marginMode', 'cross', 'isolated'),
    hedged: Boolean(raw.hedged) || undefined,
    exchangeParams: raw.exchangeParams && Object.keys(raw.exchangeParams).length ? { ...raw.exchangeParams } : undefined,
    reason: String(raw.reason ?? fallbackReason).slice(0, 200) || undefined,
  };
  return Object.fromEntries(Object.entries(intent).filter(([, v]) => v !== undefined)) as unknown as OrderIntent;
}

type Conditions = Pick<OrderIntent, 'triggerPrice' | 'stopLossPrice' | 'takeProfitPrice' | 'trailingPercent' | 'trailingAmount'>;
export const isTrailing = (o: Conditions) => o.trailingPercent !== undefined || o.trailingAmount !== undefined;
/** Closes something already held once a price is reached. */
export const isExit = (o: Conditions) => o.stopLossPrice !== undefined || o.takeProfitPrice !== undefined;
/** Sits at the exchange, or in the simulator, until the market reaches a price. */
export const isWaiting = (o: Conditions) => o.triggerPrice !== undefined || isExit(o) || isTrailing(o);

const distance = (o: OrderIntent) => (o.trailingPercent !== undefined ? `${n(o.trailingPercent)}%` : n(o.trailingAmount!));

/** Short name of the order type, for tables and chart labels. */
export function kindName(o: OrderIntent) {
  if (isTrailing(o)) return 'Trailing stop';
  if (o.stopLossPrice !== undefined) return o.takeProfitPrice !== undefined ? 'Stop and target' : 'Stop loss';
  if (o.takeProfitPrice !== undefined) return 'Take profit';
  if (o.triggerPrice !== undefined) return o.type === 'limit' ? 'Trigger limit' : 'Trigger';
  return o.type === 'limit' ? 'Limit' : 'Market';
}

/** Every condition of an order in words. Approval cards use this, so it must not leave anything out. */
export function describeOrder(o: OrderIntent): string {
  const how = o.type === 'limit' ? `at ${o.price === undefined ? 'a limit' : n(o.price)}` : 'at market';
  const exit = (e: Exit) => `${n(e.triggerPrice)}${e.price === undefined ? '' : ` (limit ${n(e.price)})`}`;
  const parts = [`${o.side} ${o.amount} ${o.symbol} ${how}`];
  if (o.triggerPrice !== undefined) parts.push(`once the price is ${o.triggerDirection ?? 'at'} ${n(o.triggerPrice)}`);
  if (o.stopLossPrice !== undefined) parts.push(`as a stop loss at ${n(o.stopLossPrice)}`);
  if (o.takeProfitPrice !== undefined) parts.push(`${o.stopLossPrice !== undefined ? 'or' : 'as'} a take profit at ${n(o.takeProfitPrice)}`);
  if (isTrailing(o)) parts.push(`trailing the best price by ${distance(o)}${o.trailingTriggerPrice === undefined ? '' : ` from ${n(o.trailingTriggerPrice)}`}`);
  if (o.stopLoss) parts.push(`then stop loss at ${exit(o.stopLoss)}`);
  if (o.takeProfit) parts.push(`then take profit at ${exit(o.takeProfit)}`);
  if (o.leverage !== undefined) parts.push(`${n(o.leverage)}x leverage`);
  if (o.marginMode) parts.push(`${o.marginMode} margin`);
  if (o.timeInForce && o.timeInForce !== 'GTC') parts.push(o.timeInForce === 'GTD' && o.expiresAt ? `expires ${new Date(o.expiresAt).toLocaleString()}` : { IOC: 'fill now or cancel the rest', FOK: 'fill whole or not at all', GTD: 'expires' }[o.timeInForce]);
  if (o.postOnly) parts.push('maker only');
  if (o.icebergAmount !== undefined) parts.push(`showing ${n(o.icebergAmount)} at a time`);
  if (o.reduceOnly) parts.push('reduce only');
  if (o.hedged) parts.push('hedge mode');
  if (o.exchangeParams) parts.push(`extra settings ${JSON.stringify(o.exchangeParams)}`);
  return parts.join(', ');
}

export interface OrderLine {
  key: string;
  price: number;
  side: 'buy' | 'sell';
  title: string;
  tone: 'up' | 'down';
  waiting: boolean;
}

/** The prices an open order acts on, for the chart. */
export function orderLines(o: OrderIntent & { level?: number }, worth: string): OrderLine[] {
  const opposite = o.side === 'buy' ? 'sell' : 'buy';
  const tone = o.side === 'buy' ? 'up' : 'down';
  const lines: OrderLine[] = [];
  const add = (key: string, price: number | undefined, title: string, t: OrderLine['tone'], waiting = true, side = o.side) => {
    if (price !== undefined && price > 0) lines.push({ key, price, side, title, tone: t, waiting });
  };
  const verb = o.side === 'buy' ? 'Buy' : 'Sell';
  if (!isWaiting(o)) add('price', o.price, `${verb} ${worth}`, tone, false);
  if (isTrailing(o)) add('trail', o.level ?? o.trailingTriggerPrice, `Trailing ${distance(o)}`, 'down');
  add('trigger', o.triggerPrice, `${verb} ${worth} ${o.triggerDirection === 'below' ? '↓' : o.triggerDirection === 'above' ? '↑' : 'trigger'}`, tone);
  add('sl', o.stopLossPrice, `Stop ${worth}`, 'down');
  add('tp', o.takeProfitPrice, `Target ${worth}`, 'up');
  add('asl', o.stopLoss?.triggerPrice, 'Stop after fill', 'down', true, opposite);
  add('atp', o.takeProfit?.triggerPrice, 'Target after fill', 'up', true, opposite);
  return lines;
}

/** What an open order waits for, so a strategy can tell its stop from its entry. */
export const conditionsOf = (o: OrderIntent) => Object.fromEntries((['triggerPrice', 'stopLossPrice', 'takeProfitPrice', 'trailingPercent', 'trailingAmount', 'reduceOnly'] as const).filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
