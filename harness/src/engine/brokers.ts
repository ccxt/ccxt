import ccxt from 'ccxt';
import { Markets, perpetual, rerouted, type Book } from './markets';
import type { Route } from './proxy';
import type { AccountConfig, OrderIntent, OrderKind, OrderRecord, Position, Side } from '../shared/types';
import { isExit, isTrailing, isWaiting } from '../shared/order';
import type { Fill, Funding, Trade } from '../shared/journal';
import type { Store } from './store';
import { uid } from './store';
import { readPast } from './history';
import { exitWaits, fired, levelOf, waitsOf, type Wait } from './triggers';

export interface Placed {
  exchangeId: string;
  status: OrderRecord['status'];
  filled: number;
  average?: number;
  feeUsd: number;
  /** Set while the order waits for a price. It clears once the order is an ordinary one. */
  kind?: OrderKind;
  error?: string;
}

export type OpenOrder = Omit<OrderIntent, 'account'> & {
  exchangeId: string;
  filled: number;
  time: number;
  kind?: OrderKind;
  level?: number;
  /** A stop or target that only closes something. Halting leaves these in place. */
  protective?: boolean;
};

export interface BrokerState {
  balances: { asset: string; total: number; free: number }[];
  positions: Position[];
  /** The exchange did not answer for positions, so an empty list says nothing. */
  positionsFailed?: boolean;
  open: OpenOrder[];
}

/** A trade the exchange lists, before its money is turned into dollars. */
export interface PastTrade extends Omit<Trade, 'unit' | 'feeUsd' | 'feeBase' | 'quote'> {
  /** What it was paid in, or what a contract settles in. */
  quote: string;
  fees: { cost: number; currency: string }[];
}

export interface Past {
  trades: PastTrade[];
  funding: { id: string; time: number; symbol: string; amount: number; currency: string }[];
  /** Open contracts once everything was read. Missing if the exchange did not say. */
  positions?: Record<string, number>;
  /** What could not be read, in plain words. */
  missing: string[];
}

/** A paper account says itself what happened, with the money in dollars. */
export type Booked = Fill | Funding;

export interface Broker {
  /** Past fills and funding since a moment. Some exchanges only answer market by market, so the ones to ask for are named. */
  history?(since: number, symbols: string[], assets: string[]): Promise<Past>;
  /** What a paper account still knows from before the journal existed. */
  past?(): { trades: PastTrade[]; positions: Record<string, number> };
  place(intent: OrderIntent): Promise<Placed>;
  cancel(exchangeId: string, symbol: string, kind?: OrderKind): Promise<void>;
  status(exchangeId: string, symbol: string, kind?: OrderKind): Promise<Placed>;
  state(): Promise<BrokerState>;
  /** Use another proxy, or none, from the next request on. */
  reroute?(route: Route): Promise<void>;
  close(): Promise<void>;
}

/** Walk the book for a size. Returns what would really fill, not the best price times the amount. */
export function walkBook(levels: [number, number][], amount: number, limit?: number, side: Side = 'buy') {
  let left = amount;
  let cost = 0;
  for (const [price, size] of levels) {
    if (limit !== undefined && (side === 'buy' ? price > limit : price < limit)) break;
    const take = Math.min(left, size);
    cost += take * price;
    left -= take;
    if (left <= 1e-12) break;
  }
  const filled = amount - Math.max(left, 0);
  return { filled, average: filled > 0 ? cost / filled : 0 };
}

interface PaperOrder {
  id: string;
  intent: OrderIntent;
  symbol: string;
  side: Side;
  amount: number;
  filled: number;
  cost: number;
  /** Limit price, once the order is in the book. */
  price?: number;
  fee: number;
  time: number;
  done?: 'filled' | 'canceled';
  reduceOnly?: boolean;
  waits?: Wait[];
  error?: string;
}

interface PaperPosition {
  amount: number;
  entry: number;
  settle: string;
  contractSize: number;
  lastFunding?: number;
  leverage?: number;
  isolated?: boolean;
  inverse?: boolean;
  mark?: number;
  expiry?: number;
  option?: { strike: number; call: boolean; base: string };
}

interface PaperBookkeeping {
  cash: Record<string, number>;
  positions: Record<string, PaperPosition>;
  orders: PaperOrder[];
}

type Contract = Pick<PaperPosition, 'contractSize' | 'inverse'>;
/** Worth of a number of contracts, in the asset the market settles in. */
const worth = (c: Contract, amount: number, price: number) => Math.abs(amount) * c.contractSize * (c.inverse ? 1 / price : price);
const profit = (p: PaperPosition, amount: number, price: number) => amount * p.contractSize * (p.inverse ? 1 / p.entry - 1 / price : price - p.entry);
/** Share of a position's worth that has to be left before it is closed by force. Exchanges use about this for small sizes. */
const MAINTENANCE = 0.005;

/**
 * Simulated account on real prices. Market orders walk the live book and pay the exchange's taker fee.
 * Resting limit orders fill only once the market trades through them, which is the pessimistic reading.
 * Conditional orders are checked every two seconds against the middle of the book, then trade like any other order.
 */
export class PaperBroker implements Broker {
  private data: PaperBookkeeping;
  private busy = false;
  private timer = setInterval(() => void this.settle(), 2000);

  constructor(private config: AccountConfig, private markets: Markets, private store: Store, private note: (title: string, text: string) => void = () => {}, private booked: (e: Booked) => void = () => {}) {
    this.data = store.read(this.path, { cash: { ...(config.paperStart ?? { USDT: 10_000 }) }, positions: {}, orders: [] });
    // Files from before conditional orders existed have no intent.
    for (const o of this.data.orders) o.intent ??= { account: config.id, symbol: o.symbol, side: o.side, type: 'limit', amount: o.amount, price: o.price };
  }

  private get path() {
    return `paper-${this.config.id}.json`;
  }

  private save() {
    this.data.orders = [...this.data.orders.filter((o) => !o.done), ...this.data.orders.filter((o) => o.done).slice(-300)];
    this.store.write(this.path, this.data);
  }

  private market(symbol: string) {
    return this.markets.market(this.config.exchange, symbol);
  }

  private book(symbol: string): Promise<Book> {
    return this.markets.read({ id: '', kind: 'book', exchange: this.config.exchange, symbol });
  }

  private async fee(symbol: string, kind: 'taker' | 'maker') {
    const m = await this.market(symbol);
    return typeof m[kind] === 'number' ? m[kind] : 0.001;
  }

  private free(asset: string) {
    let locked = 0;
    for (const o of this.data.orders) {
      if (o.done || o.waits || o.price === undefined || o.symbol.includes(':')) continue;
      const [base, quote] = this.pair(o.symbol);
      if (o.side === 'buy' && quote === asset) locked += (o.amount - o.filled) * o.price * 1.002;
      if (o.side === 'sell' && base === asset) locked += o.amount - o.filled;
    }
    for (const p of Object.values(this.data.positions)) if (p.settle === asset) locked += this.margin(p);
    return (this.data.cash[asset] ?? 0) - locked;
  }

  private pair(symbol: string) {
    return Markets.isPrediction(this.config.exchange) ? [symbol, 'USDC'] : symbol.split('/');
  }

  /** What a position ties up. A bought option costs its premium, a sold one is held against the asset behind it. */
  private margin(p: PaperPosition, amount = p.amount, price = p.entry) {
    if (p.option && amount < 0) return worth(p, amount, price) + 0.15 * Math.abs(amount) * p.contractSize * (p.settle === p.option.base ? 1 : p.option.strike);
    return worth(p, amount, price) / (p.option ? 1 : p.leverage ?? 1);
  }

  private blank(market: any): PaperPosition {
    const option = market.option ? { strike: market.strike, call: market.optionType === 'call', base: market.base } : undefined;
    // An option is quoted in what it settles in, so its profit is a plain difference even where CCXT calls it inverse.
    return { amount: 0, entry: 0, settle: market.settle, contractSize: market.contractSize ?? 1, inverse: Boolean(market.inverse && !option), expiry: market.expiry, option };
  }

  async place(intent: OrderIntent): Promise<Placed> {
    const { symbol, side } = intent;
    const market = await this.market(symbol);
    if (intent.exchangeParams) throw new Error('Paper accounts cannot simulate exchangeParams');
    if (intent.hedged) throw new Error('Paper accounts hold one position per market, so hedged is not simulated');
    if (intent.marginMode && !market.contract) throw new Error('Paper accounts do not simulate borrowing on spot. Use a perpetual to go short or to use leverage.');
    const book = await this.book(symbol);
    const mid = ((book.bids[0]?.[0] ?? book.asks[0]?.[0]) + (book.asks[0]?.[0] ?? book.bids[0]?.[0])) / 2;
    const order: PaperOrder = { id: uid('paper'), intent, symbol, side, amount: intent.amount, filled: 0, cost: 0, fee: 0, time: Date.now(), reduceOnly: Boolean(market.contract && (intent.reduceOnly || isExit(intent))) };
    if (isWaiting(intent)) order.waits = waitsOf(intent, mid);
    else await this.execute(order, intent.type === 'limit' ? intent.price : undefined, book, true);
    this.data.orders.push(order);
    this.save();
    return this.view(order);
  }

  /** Sends an order to the simulated market. `strict` is a new order, which is refused whole when it cannot be done. */
  private async execute(order: PaperOrder, limit: number | undefined, book: Book, strict: boolean) {
    const { intent, symbol, side } = order;
    const market = await this.market(symbol);
    const position = this.data.positions[symbol];
    if (order.reduceOnly) {
      const closable = position && (side === 'sell') === position.amount > 0 ? Math.abs(position.amount) : 0;
      if (!closable) throw new Error('reduceOnly order, but there is no position to reduce');
      order.amount = Math.min(order.amount, closable);
    } else if (!strict && !market.contract && side === 'sell') {
      order.amount = Math.min(order.amount, Math.max(this.free(market.base), 0));
      if (!order.amount) throw new Error(`No ${market.base} left to sell`);
    }
    const { amount } = order;
    const levels = side === 'buy' ? book.asks : book.bids;
    const fill = walkBook(levels, amount, limit, side);
    if (intent.postOnly && fill.filled > 0) throw new Error('postOnly order would have taken liquidity');
    if (limit === undefined && fill.filled < amount * 0.999) {
      if (strict) throw new Error(`The visible book only holds ${fill.filled} of ${amount}`);
      // A stop has to get out, so what the visible book does not hold is taken a little worse than its last level.
      const last = (levels[levels.length - 1]?.[0] ?? 0) * (side === 'buy' ? 1.01 : 0.99);
      if (!last) throw new Error('Nobody is quoting this market');
      fill.average = (fill.average * fill.filled + last * (amount - fill.filled)) / amount;
      fill.filled = amount;
    }
    const worst = limit === undefined ? fill.average : Math.max(limit, fill.average);
    if (!market.contract) {
      const need = side === 'buy' ? amount * worst * (1 + (await this.fee(symbol, 'taker'))) : amount;
      const asset = side === 'buy' ? market.quote : market.base;
      if (this.free(asset) + 1e-9 < need) throw new Error(`Insufficient ${asset}: need ${need.toPrecision(6)}, free ${this.free(asset).toPrecision(6)}`);
    } else if (!order.reduceOnly) {
      const next: PaperPosition = { ...(position ?? this.blank(market)), leverage: intent.leverage ?? position?.leverage ?? 1 };
      const signed = side === 'buy' ? amount : -amount;
      const reducing = position && Math.sign(position.amount) !== Math.sign(signed) && Math.abs(position.amount) >= amount;
      // Closing part of a flipped position frees its margin first.
      const opening = position && Math.sign(position.amount) !== Math.sign(signed) ? amount - Math.abs(position.amount) : amount;
      const need = this.margin(next, Math.sign(signed) * opening, worst);
      const freed = opening < amount ? this.margin(position!) : 0;
      if (!reducing && this.free(market.settle) + freed < need) {
        const has = Object.keys(this.data.cash).filter((a) => this.free(a) > 0 && a !== market.settle);
        throw new Error(`Insufficient ${market.settle} margin: need ${need.toPrecision(6)}, free ${(this.free(market.settle) + freed).toPrecision(6)}${(this.data.cash[market.settle] ?? 0) > 0 || !has.length ? '' : `. ${symbol} settles in ${market.settle}, and this paper account holds ${has.join(', ')}. Use a paper account that starts with ${market.settle}`}`);
      }
    }
    order.price = limit;
    const { timeInForce } = intent;
    if (timeInForce === 'FOK' && fill.filled < amount * 0.999) order.done = 'canceled';
    else if (fill.filled > 0) await this.fill(order, fill.filled, fill.average, 'taker');
    if (timeInForce === 'IOC' && !order.done) order.done = 'canceled';
    if (order.done && order.filled > 0) this.attach(order);
  }

  /** The stop and target that came with an entry start once it has filled, for the amount that filled. */
  private attach(entry: PaperOrder) {
    const exits = exitWaits(entry.intent);
    if (!exits) return;
    const { account, symbol, stopLoss, takeProfit } = entry.intent;
    const intent: OrderIntent = { account, symbol, side: exits.side, type: 'market', amount: entry.filled, stopLossPrice: stopLoss?.triggerPrice, takeProfitPrice: takeProfit?.triggerPrice, reason: entry.intent.reason };
    this.data.orders.push({ id: uid('paper'), intent, symbol, side: exits.side, amount: entry.filled, filled: 0, cost: 0, fee: 0, time: Date.now(), reduceOnly: symbol.includes(':'), waits: exits.waits });
  }

  private async fill(order: PaperOrder, amount: number, price: number, liquidity: 'taker' | 'maker') {
    const market = await this.market(order.symbol);
    const rate = await this.fee(order.symbol, liquidity);
    const cash = this.data.cash;
    const sign = order.side === 'buy' ? 1 : -1;
    let fee: number;
    if (market.contract) {
      const p = (this.data.positions[order.symbol] ??= this.blank(market));
      if (order.intent.leverage) p.leverage = order.intent.leverage;
      if (order.intent.marginMode) p.isolated = order.intent.marginMode === 'isolated';
      fee = worth(p, amount, price) * rate;
      const closing = p.amount !== 0 && Math.sign(p.amount) !== sign ? Math.min(Math.abs(p.amount), amount) : 0;
      cash[p.settle] = (cash[p.settle] ?? 0) + (closing ? profit(p, closing * Math.sign(p.amount), price) : 0) - fee;
      const opening = amount - closing;
      const before = Math.abs(p.amount) - closing;
      p.amount += sign * amount;
      if (opening > 0) {
        const old = closing ? 0 : before;
        p.entry = !old ? price : p.inverse ? (old + opening) / (old / p.entry + opening / price) : (old * p.entry + opening * price) / (old + opening);
      }
      p.mark = price;
      if (Math.abs(p.amount) < 1e-12) delete this.data.positions[order.symbol];
    } else {
      const { base, quote } = market;
      fee = amount * price * rate;
      cash[base] = (cash[base] ?? 0) + sign * amount;
      cash[quote] = (cash[quote] ?? 0) - sign * amount * price - fee;
      if (Math.abs(cash[base]) < 1e-12) delete cash[base];
    }
    order.filled += amount;
    order.cost += amount * price;
    const quote = market.contract ? market.settle : market.quote;
    const unit = await this.markets.usd(this.config.exchange, quote);
    order.fee += fee * unit;
    this.booked({
      kind: 'fill', id: uid('fill'), time: Date.now(), symbol: order.symbol, side: order.side, amount, price, order: order.id, quote, unit, feeUsd: fee * unit,
      ...(market.contract ? { contract: true, size: market.contractSize ?? 1, inverse: Boolean(market.inverse && !market.option) } : { base: market.base }),
    });
    if (order.filled >= order.amount - 1e-12) order.done = 'filled';
  }

  /** Moves the simulation on: conditional orders, resting orders, funding, expiry and forced closing. */
  private async settle() {
    if (this.busy) return;
    this.busy = true;
    let changed = false;
    try {
      for (const order of this.data.orders.filter((o) => !o.done)) {
        // One market without data must not hold up the others.
        changed = (await this.advance(order).catch(() => false)) || changed;
      }
      for (const [symbol, p] of Object.entries(this.data.positions)) changed = (await this.carry(symbol, p).catch(() => false)) || changed;
      if (changed) this.save();
    } finally {
      this.busy = false;
    }
  }

  private async advance(order: PaperOrder): Promise<boolean> {
    if (order.intent.expiresAt && Date.now() >= order.intent.expiresAt) {
      order.done = 'canceled';
      return true;
    }
    const p = this.data.positions[order.symbol];
    if (order.reduceOnly && !(p && (order.side === 'sell') === p.amount > 0)) {
      order.done = 'canceled';
      return true;
    }
    const book = await this.book(order.symbol);
    if (order.done || !book.bids[0] || !book.asks[0]) return false;
    if (order.waits) {
      const mid = (book.bids[0][0] + book.asks[0][0]) / 2;
      const before = order.waits.map((w) => w.best).join();
      const hit = fired(order.waits, mid, mid);
      if (!hit) return before !== order.waits.map((w) => w.best).join();
      order.waits = undefined;
      try {
        await this.execute(order, hit.limit, book, false);
      } catch (e: any) {
        order.done = 'canceled';
        order.error = `Triggered, but it could not trade: ${e.message}`;
        this.note('A triggered order could not trade', `${order.side} ${order.amount} ${order.symbol}: ${e.message}`);
      }
      return true;
    }
    const best = order.side === 'buy' ? book.asks[0][0] : book.bids[0][0];
    if (order.side === 'buy' ? best >= order.price! : best <= order.price!) return false;
    if (order.reduceOnly) order.amount = Math.min(order.amount, order.filled + Math.abs(p.amount));
    await this.fill(order, order.amount - order.filled, order.price!, 'maker');
    this.attach(order);
    return true;
  }

  /** What time does to a position. */
  private async carry(symbol: string, p: PaperPosition): Promise<boolean> {
    const unit = () => this.markets.usd(this.config.exchange, p.settle);
    const close = async (price: number) => {
      const usd = await unit();
      this.data.cash[p.settle] = (this.data.cash[p.settle] ?? 0) + profit(p, p.amount, price);
      this.booked({ kind: 'fill', id: uid('fill'), time: Date.now(), symbol, side: p.amount > 0 ? 'sell' : 'buy', amount: Math.abs(p.amount), price, contract: true, size: p.contractSize, inverse: p.inverse, quote: p.settle, unit: usd, feeUsd: 0 });
      delete this.data.positions[symbol];
    };
    if (p.expiry && Date.now() >= p.expiry) {
      let price = p.mark ?? p.entry;
      const spot = await this.markets.usd(this.config.exchange, p.option?.base ?? symbol.split('/')[0]);
      if (p.option) price = Math.max(0, p.option.call ? spot - p.option.strike : p.option.strike - spot) / (p.settle === p.option.base ? spot : 1);
      else price = spot;
      await close(price);
      this.note('A contract expired', `${p.amount} ${symbol} settled at ${price.toPrecision(6)}.`);
      return true;
    }
    const book = await this.book(symbol);
    if (!book.bids[0] || !book.asks[0]) return false;
    p.mark = (book.bids[0][0] + book.asks[0][0]) / 2;
    const same = Object.values(this.data.positions).filter((x) => x.settle === p.settle && !x.isolated);
    const left = p.isolated ? this.margin(p) + profit(p, p.amount, p.mark) : (this.data.cash[p.settle] ?? 0) + same.reduce((s, x) => s + profit(x, x.amount, x.mark ?? x.entry), 0);
    const needed = (p.isolated ? [p] : same).reduce((s, x) => s + worth(x, x.amount, x.mark ?? x.entry), 0) * MAINTENANCE;
    if (left <= needed && !(p.option && p.amount > 0)) {
      await close(p.mark);
      this.note('A position was liquidated', `${p.amount} ${symbol} was closed at ${p.mark.toPrecision(6)}, because the loss used up its margin.`);
      return true;
    }
    if (p.expiry && !perpetual(await this.market(symbol))) return false; // a dated future pays none
    const f = await this.markets.fundingRate(this.config.exchange, symbol).catch(() => undefined);
    if (!f?.next) return false;
    const changed = p.lastFunding !== f.next;
    if (p.lastFunding && f.next > p.lastFunding && Date.now() >= p.lastFunding) {
      const paid = Math.sign(p.amount) * worth(p, p.amount, f.mark ?? p.mark) * f.rate;
      const usd = await unit();
      this.data.cash[p.settle] -= paid;
      this.booked({ kind: 'funding', id: uid('fund'), time: Date.now(), symbol, usd: -paid * usd });
    }
    p.lastFunding = f.next;
    return changed;
  }

  past() {
    const trades = this.data.orders.filter((o) => o.filled > 0).map((o): PastTrade => {
      const contract = o.symbol.includes(':');
      const [base, rest] = this.pair(o.symbol);
      const quote = contract ? rest.split(':')[1].split('-')[0] : rest;
      const p = this.data.positions[o.symbol];
      return {
        id: `old:${o.id}`, order: o.id, time: o.time, symbol: o.symbol, side: o.side, amount: o.filled, price: o.cost / o.filled, quote, fees: [{ cost: o.fee, currency: 'USD' }],
        ...(contract ? { contract: true, size: p?.contractSize, inverse: p?.inverse } : { base }),
      };
    });
    return { trades, positions: Object.fromEntries(Object.entries(this.data.positions).map(([k, p]) => [k, p.amount])) };
  }

  private view(o: PaperOrder): Placed {
    return { exchangeId: o.id, status: o.done ?? 'open', filled: o.filled, average: o.filled ? o.cost / o.filled : undefined, feeUsd: o.fee, kind: o.waits ? 'trigger' : undefined, error: o.error };
  }

  async cancel(id: string) {
    const order = this.data.orders.find((o) => o.id === id);
    if (!order) throw new Error('No such order');
    if (!order.done) {
      order.done = 'canceled';
      if (order.filled > 0) this.attach(order);
    }
    this.save();
  }

  async status(id: string) {
    const order = this.data.orders.find((o) => o.id === id);
    if (!order) throw new Error('No such order');
    return this.view(order);
  }

  async state(): Promise<BrokerState> {
    const positions = await Promise.all(Object.entries(this.data.positions).map(async ([symbol, p]) => {
      const book = await this.book(symbol).catch(() => undefined);
      const mark = book?.bids[0] && book.asks[0] ? (book.bids[0][0] + book.asks[0][0]) / 2 : p.mark ?? p.entry;
      const unit = await this.markets.usd(this.config.exchange, p.settle);
      return { symbol, amount: p.amount, entry: p.entry, mark, unrealizedUsd: profit(p, p.amount, mark) * unit, leverage: p.option ? undefined : p.leverage ?? 1, expiry: p.expiry, marginMode: p.isolated ? 'isolated' as const : undefined };
    }));
    return {
      balances: Object.entries(this.data.cash).filter(([, v]) => Math.abs(v) > 1e-12).map(([asset, total]) => ({ asset, total, free: this.free(asset) })),
      positions,
      open: this.data.orders.filter((o) => !o.done).map(({ intent: { account, ...intent }, ...o }) => ({
        ...intent,
        // A conditional order that fired and now rests is an ordinary limit order.
        ...(!o.waits && { triggerPrice: undefined, stopLossPrice: undefined, takeProfitPrice: undefined, trailingPercent: undefined, trailingAmount: undefined }),
        type: o.price !== undefined ? ('limit' as const) : intent.type,
        exchangeId: o.id, amount: o.amount, filled: o.filled, price: o.price ?? intent.price, time: o.time, reduceOnly: o.reduceOnly || undefined, kind: o.waits ? ('trigger' as const) : undefined,
        level: o.waits?.filter((w) => w.what === 'trail').map(levelOf)[0],
        protective: Boolean(o.waits && (isExit(intent) || (isTrailing(intent) && (o.reduceOnly || (o.side === 'sell' && !o.symbol.includes(':')))))),
      })),
    };
  }

  async close() {
    clearInterval(this.timer);
  }
}

/** A real account: production, exchange testnet or exchange demo mode, through CCXT. */
export class ExchangeBroker implements Broker {
  private ex: any;
  private ready: Promise<any>;

  constructor(private config: AccountConfig, credentials: Record<string, string>, private markets: Markets, route: Route = {}) {
    this.ex = Markets.create(config.exchange, { ...credentials, ...route });
    if (config.env === 'sandbox') this.ex.setSandboxMode(true);
    if (config.env === 'demo') this.ex.enableDemoTrading(true);
    this.ready = this.load();
    this.ready.catch(() => {});
  }

  private async load() {
    if (!Markets.isPrediction(this.config.exchange)) await this.ex.loadMarkets();
  }

  private async client() {
    try {
      await this.ready;
    } catch {
      await (this.ready = this.load());
    }
    return this.ex;
  }

  private async view(o: any, kind?: OrderKind): Promise<Placed> {
    const status = o.status === 'closed' ? 'filled' : o.status === 'canceled' || o.status === 'expired' ? 'canceled' : o.status === 'rejected' ? 'rejected' : 'open';
    const fees = [...(o.fees ?? []), ...(o.fee && !o.fees?.length ? [o.fee] : [])].filter((f: any) => f?.cost);
    let feeUsd = 0;
    for (const f of fees) feeUsd += f.cost * (await this.markets.usd(this.config.exchange, f.currency).catch(() => 0));
    return { exchangeId: String(o.id), status, filled: o.filled ?? 0, average: o.average ?? undefined, feeUsd, kind: status === 'open' ? kind : undefined };
  }

  /** The unified CCXT parameters for an order. */
  private params(ex: any, o: OrderIntent): Record<string, unknown> {
    const contract = o.symbol.includes(':');
    const price = (v: number) => Number(ex.priceToPrecision(o.symbol, v));
    const exit = (e: { triggerPrice: number; price?: number }) => ({ triggerPrice: price(e.triggerPrice), ...(e.price !== undefined && { type: 'limit', price: price(e.price) }) });
    const p: Record<string, unknown> = { ...o.exchangeParams };
    if ((o.reduceOnly || isExit(o)) && contract) p.reduceOnly = true;
    if (o.postOnly) p.postOnly = true;
    if (o.triggerPrice !== undefined) {
      p.triggerPrice = price(o.triggerPrice);
      p.triggerDirection = o.triggerDirection === 'below' ? 'descending' : 'ascending';
    }
    if (o.stopLossPrice !== undefined) p.stopLossPrice = price(o.stopLossPrice);
    if (o.takeProfitPrice !== undefined) p.takeProfitPrice = price(o.takeProfitPrice);
    if (o.trailingPercent !== undefined) p.trailingPercent = o.trailingPercent;
    if (o.trailingAmount !== undefined) p.trailingAmount = price(o.trailingAmount);
    if (o.trailingTriggerPrice !== undefined) p.trailingTriggerPrice = price(o.trailingTriggerPrice);
    if (o.stopLoss) p.stopLoss = exit(o.stopLoss);
    if (o.takeProfit) p.takeProfit = exit(o.takeProfit);
    if (o.timeInForce && o.timeInForce !== 'GTC') p.timeInForce = o.timeInForce;
    if (o.expiresAt) Object.assign(p, this.config.exchange.startsWith('coinbase') ? { end_time: new Date(o.expiresAt).toISOString() } : { goodTillDate: o.expiresAt });
    if (o.icebergAmount !== undefined) p.icebergAmount = Number(ex.amountToPrecision(o.symbol, o.icebergAmount));
    if (o.marginMode) p.marginMode = o.marginMode;
    if (o.hedged) p.hedged = true;
    // CCXT files a stop on plain OKX spot under cross margin, which accounts without borrowing refuse.
    if (isExit(o) && !contract && !o.marginMode && /okx/.test(this.config.exchange)) p.tdMode = 'cash';
    return p;
  }

  async place(intent: OrderIntent) {
    const ex = await this.client();
    const { symbol } = intent;
    const prediction = Markets.isPrediction(this.config.exchange);
    const params = prediction ? { ...(intent.postOnly && { postOnly: true }) } : this.params(ex, intent);
    const kind: OrderKind | undefined = isTrailing(intent) ? 'trailing' : isWaiting(intent) ? 'trigger' : undefined;
    let size = intent.amount;
    if (/okx/.test(this.config.exchange) && kind && intent.type === 'market' && intent.side === 'buy' && !symbol.includes(':')) {
      // OKX reads the size of a conditional market buy on spot as money to spend, whatever CCXT tells it (checked on its
      // demo, December 2026). Passing coins through would buy a very different amount.
      if (intent.triggerPrice === undefined) throw new Error('OKX sizes this kind of buy in money instead of coins on spot, so it was not sent. Use a trigger order, or a limit price.');
      size *= intent.triggerPrice;
    }
    const amount = prediction ? size : Number(ex.amountToPrecision(symbol, size));
    // Some exchanges price a market buy by cost and need a reference price to work it out.
    const price = intent.price === undefined ? undefined : prediction ? intent.price : Number(ex.priceToPrecision(symbol, intent.price));
    if (intent.leverage !== undefined && ex.has.setLeverage) {
      try {
        await ex.setLeverage(intent.leverage, symbol, intent.marginMode ? { marginMode: intent.marginMode } : {});
      } catch (e: any) {
        if (!/not modified|no need|already/i.test(e.message)) throw new Error(`The leverage could not be set, so no order was sent. ${e.message}`);
      }
    }
    const placed = await ex.createOrder(symbol, intent.type, intent.side, amount, price, params);
    if (!kind && placed.status && placed.filled !== undefined) return this.view(placed);
    try {
      return await this.status(placed.id, symbol, kind);
    } catch {
      return this.view({ ...placed, status: placed.status ?? 'open' }, kind);
    }
  }

  /**
   * Conditional orders sit in a separate list on some exchanges, and each list only knows its own ids. The likely one is
   * asked first. Only an answer of "not here" leads to the next: a lost connection must never look like a missing order.
   */
  private async either<T>(symbol: string, kind: OrderKind | undefined, ask: (params: Record<string, unknown>) => Promise<T>): Promise<T> {
    if (!kind) return ask({});
    const separate = this.lists(symbol).length > 0;
    const flagged: Record<string, unknown>[] = kind === 'trailing' ? [{ trailing: true }, { trigger: true }] : [{ trigger: true }, ...(this.config.exchange === 'htx' ? [{ stopLossTakeProfit: true }] : [])];
    let last: unknown;
    for (const params of separate ? [...flagged, {}] : [{}, ...flagged]) {
      try {
        return await ask(params);
      } catch (e: any) {
        if (e instanceof (ccxt as any).NetworkError) throw e;
        if (!last || e instanceof (ccxt as any).OrderNotFound) last = e;
      }
    }
    throw last;
  }

  /** The extra lists of conditional orders this exchange keeps. */
  private lists(symbol?: string): Record<string, unknown>[] {
    // OKX files each type apart. Its regions behave alike.
    if (/okx/.test(this.config.exchange)) return ['conditional', 'oco', 'trigger', 'move_order_stop', 'iceberg', 'twap'].map((ordType) => ({ trigger: true, ordType }));
    const f = this.ex.features ?? {};
    const all = symbol ? [this.ex.featureValue(symbol, 'fetchOpenOrders')] : [f.spot, f.swap?.linear, f.swap?.inverse, f.future?.linear, f.future?.inverse].map((x: any) => x?.fetchOpenOrders);
    return [...(all.some((x: any) => x?.trigger) ? [{ trigger: true }] : []), ...(all.some((x: any) => x?.trailing) ? [{ trailing: true }] : [])];
  }

  async cancel(id: string, symbol: string, kind?: OrderKind) {
    const ex = await this.client();
    await this.either(symbol, kind, (params) => ex.cancelOrder(id, symbol, params));
  }

  async status(id: string, symbol: string, kind?: OrderKind): Promise<Placed> {
    const ex = await this.client();
    if (ex.has.fetchOrder) {
      let order: any;
      try {
        order = await this.either(symbol, kind, (params) => ex.fetchOrder(id, symbol, params));
      } catch (e) {
        if (kind && e instanceof (ccxt as any).OrderNotFound) return { exchangeId: id, status: 'canceled', filled: 0, feeUsd: 0, error: 'The exchange no longer lists this order. It was triggered or canceled there, so check your recent fills.' };
        throw e;
      }
      // Once triggered, some exchanges send a new order with its own id. From then on that is the one to follow.
      const child = kind && order.status !== 'open' && [order.info?.ordId, order.info?.ordIdList?.[0], order.info?.actualOrderId].find((x) => x && String(x) !== '0' && String(x) !== id);
      if (child) return this.view(await ex.fetchOrder(String(child), symbol));
      return this.view(order, kind);
    }
    const open = await ex.fetchOpenOrders(symbol);
    const found = open.find((o: any) => String(o.id) === id);
    if (found) return this.view(found, kind);
    const trades = (await ex.fetchMyTrades(symbol)).filter((t: any) => String(t.order) === id);
    const filled = trades.reduce((s: number, t: any) => s + t.amount, 0);
    const cost = trades.reduce((s: number, t: any) => s + t.amount * t.price, 0);
    return this.view({ id, status: filled ? 'closed' : 'canceled', filled, average: filled ? cost / filled : undefined, fees: trades.map((t: any) => t.fee) });
  }

  async state(): Promise<BrokerState> {
    const ex = await this.client();
    let positionsFailed = false;
    const [balance, positions, open] = await Promise.all([
      ex.fetchBalance(),
      ex.has.fetchPositions ? ex.fetchPositions().catch(() => ((positionsFailed = true), [])) : [],
      this.openOrders(ex),
    ]);
    // OKX counts the open profit into its totals, and the positions below bring it too. If they are missing it stays in.
    const profitIn: Record<string, number> = {};
    if (/okx/.test(this.config.exchange) && !positionsFailed) for (const d of balance.info?.data?.[0]?.details ?? []) profitIn[ex.safeCurrencyCode(d.ccy)] = Number(d.upl) || 0;
    return {
      // Below zero is a debt, for example a loss in dollars on an account that holds euros.
      balances: Object.entries(balance.total ?? {}).map(([asset, total]) => ({ asset, total: Number(total) - (profitIn[asset] ?? 0), free: Number(balance.free?.[asset] ?? 0) })).filter((b) => b.total),
      positions: await Promise.all(positions.filter((p: any) => Number(p.contracts)).map(async (p: any) => ({
        symbol: p.symbol ?? p.outcome,
        amount: Number(p.contracts) * (p.side === 'short' ? -1 : 1),
        entry: p.entryPrice ?? 0,
        mark: p.markPrice ?? p.entryPrice ?? 0,
        // A coin-settled position reports its profit in that coin.
        unrealizedUsd: (p.unrealizedPnl ?? 0) * (await this.markets.usd(this.config.exchange, ex.markets?.[p.symbol]?.settle ?? 'USD').catch(() => 0)),
        leverage: p.leverage ?? undefined,
        liquidation: p.liquidationPrice ?? undefined,
        expiry: ex.markets?.[p.symbol]?.expiry ?? undefined,
        marginMode: p.marginMode === 'isolated' || p.marginMode === 'cross' ? p.marginMode : undefined,
        hedged: p.hedged || undefined,
      }))),
      positionsFailed,
      open,
    };
  }

  async history(since: number, symbols: string[], assets: string[]): Promise<Past> {
    const ex = await this.client();
    return readPast(ex, this.config.exchange, since, symbols, assets);
  }

  private async openOrders(ex: any): Promise<OpenOrder[]> {
    if (!ex.has.fetchOpenOrders) return [];
    ex.options.warnOnFetchOpenOrdersWithoutSymbol = false;
    const read = async (params?: Record<string, unknown>) => {
      try {
        return (await (params ? ex.fetchOpenOrders(undefined, undefined, undefined, params) : ex.fetchOpenOrders())) as any[];
      } catch {
        return []; // some exchanges only list open orders per market; orders placed here are tracked anyway
      }
    };
    const lists = Markets.isPrediction(this.config.exchange) ? [] : this.lists();
    const results = await Promise.all([read(), ...lists.map(read)]);
    const seen = new Map<string, OpenOrder>();
    results.forEach((orders, i) => {
      const list = i ? lists[i - 1] : undefined;
      for (const o of orders) if (!seen.has(String(o.id))) seen.set(String(o.id), this.opened(ex, o, list && (list.trailing || list.ordType === 'move_order_stop' ? 'trailing' : 'trigger')));
    });
    return [...seen.values()];
  }

  private opened(ex: any, o: any, listed?: OrderKind): OpenOrder {
    const symbol = o.symbol ?? o.outcome;
    const set = (v: any) => (Number(v) > 0 ? Number(v) : undefined);
    const ratio = set(o.info?.callbackRatio);
    const plain = !listed && !set(o.triggerPrice); // an entry that carries exits is still an ordinary order
    const own: Partial<OrderIntent> = {
      triggerPrice: set(o.stopLossPrice) || set(o.takeProfitPrice) || listed === 'trailing' ? undefined : set(o.triggerPrice),
      ...(plain
        ? { stopLoss: set(o.stopLossPrice) ? { triggerPrice: o.stopLossPrice } : undefined, takeProfit: set(o.takeProfitPrice) ? { triggerPrice: o.takeProfitPrice } : undefined }
        : { stopLossPrice: set(o.stopLossPrice), takeProfitPrice: set(o.takeProfitPrice) }),
      trailingPercent: ratio ? ratio * 100 : undefined,
      trailingAmount: ratio ? undefined : set(o.info?.callbackSpread),
    };
    const reduceOnly = Boolean(o.reduceOnly) || undefined;
    const spotSell = o.side === 'sell' && Boolean(ex.markets?.[symbol]?.spot);
    return {
      exchangeId: String(o.id), symbol, side: o.side, type: set(o.price) ? 'limit' : 'market', amount: o.amount ?? 0, filled: o.filled ?? 0, price: set(o.price), time: o.timestamp ?? Date.now(), reduceOnly,
      ...own,
      kind: listed ?? (own.triggerPrice || own.stopLossPrice || own.takeProfitPrice ? 'trigger' : undefined),
      level: listed === 'trailing' ? set(o.triggerPrice) : undefined,
      protective: !plain && Boolean(reduceOnly || spotSell) && (isExit(own) || isTrailing(own)),
    };
  }

  reroute(route: Route) {
    return rerouted(this.ex, route);
  }

  async close() {
    await this.ex.close?.();
  }
}
