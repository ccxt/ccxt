import { Markets, type Book } from './markets';
import type { AccountConfig, OrderIntent, OrderRecord, Position, Side } from '../shared/types';
import type { Store } from './store';
import { uid } from './store';

export interface Placed {
  exchangeId: string;
  status: OrderRecord['status'];
  filled: number;
  average?: number;
  feeUsd: number;
}

export interface BrokerState {
  balances: { asset: string; total: number; free: number }[];
  positions: Position[];
  open: { exchangeId: string; symbol: string; side: Side; amount: number; filled: number; price?: number; time: number }[];
}

export interface Broker {
  place(intent: OrderIntent): Promise<Placed>;
  cancel(exchangeId: string, symbol: string): Promise<void>;
  status(exchangeId: string, symbol: string): Promise<Placed>;
  state(): Promise<BrokerState>;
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
  symbol: string;
  side: Side;
  amount: number;
  filled: number;
  cost: number;
  price: number;
  fee: number;
  time: number;
  done?: 'filled' | 'canceled';
  reduceOnly?: boolean;
}

interface PaperBookkeeping {
  cash: Record<string, number>;
  positions: Record<string, { amount: number; entry: number; settle: string; contractSize: number; lastFunding?: number }>;
  orders: PaperOrder[];
}

/**
 * Simulated account on real prices. Market orders walk the live book and pay the exchange's taker fee.
 * Resting limit orders fill only once the market trades through them, which is the pessimistic reading.
 */
export class PaperBroker implements Broker {
  private data: PaperBookkeeping;
  private timer = setInterval(() => void this.settle().catch(() => {}), 2000);

  constructor(private config: AccountConfig, private markets: Markets, private store: Store) {
    this.data = store.read(this.path, { cash: { ...(config.paperStart ?? { USDT: 10_000 }) }, positions: {}, orders: [] });
  }

  private get path() {
    return `paper-${this.config.id}.json`;
  }

  private save() {
    this.data.orders = [...this.data.orders.filter((o) => !o.done), ...this.data.orders.filter((o) => o.done).slice(-300)];
    this.store.write(this.path, this.data);
  }

  private async fee(symbol: string, kind: 'taker' | 'maker') {
    const m = await this.markets.market(this.config.exchange, symbol);
    return typeof m[kind] === 'number' ? m[kind] : 0.001;
  }

  private free(asset: string) {
    let locked = 0;
    for (const o of this.data.orders) {
      if (o.done || o.symbol.includes(':')) continue;
      const [base, quote] = this.pair(o.symbol);
      if (o.side === 'buy' && quote === asset) locked += (o.amount - o.filled) * o.price * 1.002;
      if (o.side === 'sell' && base === asset) locked += o.amount - o.filled;
    }
    return (this.data.cash[asset] ?? 0) - locked;
  }

  private pair(symbol: string) {
    return Markets.isPrediction(this.config.exchange) ? [symbol, 'USDC'] : symbol.split('/');
  }

  async place(intent: OrderIntent): Promise<Placed> {
    const { symbol, side, type, price } = intent;
    const market = await this.markets.market(this.config.exchange, symbol);
    const book: Book = await this.markets.read({ id: '', kind: 'book', exchange: this.config.exchange, symbol });
    let amount = intent.amount;
    const position = this.data.positions[symbol];
    if (intent.reduceOnly && market.contract) {
      const closable = position && (side === 'sell') === position.amount > 0 ? Math.abs(position.amount) : 0;
      if (!closable) throw new Error('reduceOnly order, but there is no position to reduce');
      amount = Math.min(amount, closable);
    }
    const levels = side === 'buy' ? book.asks : book.bids;
    const fill = walkBook(levels, amount, type === 'limit' ? price : undefined, side);
    if (intent.postOnly && fill.filled > 0) throw new Error('postOnly order would have taken liquidity');
    if (type === 'market' && fill.filled < amount * 0.999) throw new Error(`The visible book only holds ${fill.filled} of ${amount}`);
    const worst = type === 'limit' ? Math.max(price!, fill.average) : fill.average;
    if (!market.contract) {
      const need = side === 'buy' ? amount * worst * (1 + (await this.fee(symbol, 'taker'))) : amount;
      const asset = side === 'buy' ? market.quote : market.base;
      if (this.free(asset) + 1e-9 < need) throw new Error(`Insufficient ${asset}: need ${need.toPrecision(6)}, free ${this.free(asset).toPrecision(6)}`);
    } else if (!intent.reduceOnly) {
      // One-times margin: the simulator does not hand out leverage.
      const held = Object.entries(this.data.positions).reduce((sum, [, p]) => sum + Math.abs(p.amount * p.entry * p.contractSize), 0);
      const reducing = position && Math.sign(position.amount) !== (side === 'buy' ? 1 : -1) && Math.abs(position.amount) >= amount;
      const need = amount * worst * (market.contractSize ?? 1);
      if (!reducing && (this.data.cash[market.settle] ?? 0) - held < need) throw new Error(`Insufficient ${market.settle} margin: need ${need.toFixed(2)}`);
    }
    const order: PaperOrder = { id: uid('paper'), symbol, side, amount, filled: 0, cost: 0, price: type === 'limit' ? price! : fill.average, fee: 0, time: Date.now(), reduceOnly: intent.reduceOnly };
    this.data.orders.push(order);
    if (fill.filled > 0) await this.fill(order, fill.filled, fill.average, 'taker');
    this.save();
    return this.view(order);
  }

  private async fill(order: PaperOrder, amount: number, price: number, liquidity: 'taker' | 'maker') {
    const market = await this.markets.market(this.config.exchange, order.symbol);
    const size = market.contract ? market.contractSize ?? 1 : 1;
    const fee = amount * price * size * (await this.fee(order.symbol, liquidity));
    const cash = this.data.cash;
    const sign = order.side === 'buy' ? 1 : -1;
    if (market.contract) {
      const p = (this.data.positions[order.symbol] ??= { amount: 0, entry: 0, settle: market.settle, contractSize: size });
      const closing = p.amount !== 0 && Math.sign(p.amount) !== sign ? Math.min(Math.abs(p.amount), amount) : 0;
      cash[p.settle] = (cash[p.settle] ?? 0) + closing * (price - p.entry) * Math.sign(p.amount) * size - fee;
      const opening = amount - closing;
      const before = Math.abs(p.amount) - closing;
      p.amount += sign * amount;
      if (opening > 0) p.entry = (before * (closing ? 0 : p.entry) + opening * price) / (closing ? opening : before + opening);
      if (Math.abs(p.amount) < 1e-12) delete this.data.positions[order.symbol];
    } else {
      const { base, quote } = market;
      cash[base] = (cash[base] ?? 0) + sign * amount;
      cash[quote] = (cash[quote] ?? 0) - sign * amount * price - fee;
      if (Math.abs(cash[base]) < 1e-12) delete cash[base];
    }
    order.filled += amount;
    order.cost += amount * price;
    order.fee += fee * (await this.markets.usd(this.config.exchange, market.contract ? market.settle : market.quote));
    if (order.filled >= order.amount - 1e-12) order.done = 'filled';
  }

  /** Fill resting orders the market has traded through, and pay or charge funding on perpetuals. */
  private async settle() {
    let changed = false;
    for (const order of this.data.orders.filter((o) => !o.done)) {
      const book: Book = await this.markets.read({ id: '', kind: 'book', exchange: this.config.exchange, symbol: order.symbol });
      if (order.done) continue;
      const best = order.side === 'buy' ? book.asks[0]?.[0] : book.bids[0]?.[0];
      if (best === undefined || (order.side === 'buy' ? best >= order.price : best <= order.price)) continue;
      const p = this.data.positions[order.symbol];
      if (order.reduceOnly && !(p && (order.side === 'sell') === p.amount > 0)) order.done = 'canceled';
      else await this.fill(order, order.amount - order.filled, order.price, 'maker');
      changed = true;
    }
    for (const [symbol, p] of Object.entries(this.data.positions)) {
      const f = await this.markets.fundingRate(this.config.exchange, symbol).catch(() => undefined);
      if (!f?.next) continue;
      if (p.lastFunding && f.next > p.lastFunding && Date.now() >= p.lastFunding) {
        this.data.cash[p.settle] -= p.amount * (f.mark ?? p.entry) * p.contractSize * f.rate;
        changed = true;
      }
      if (p.lastFunding !== f.next) changed = true;
      p.lastFunding = f.next;
    }
    if (changed) this.save();
  }

  private view(o: PaperOrder): Placed {
    return { exchangeId: o.id, status: o.done ?? 'open', filled: o.filled, average: o.filled ? o.cost / o.filled : undefined, feeUsd: o.fee };
  }

  async cancel(id: string) {
    const order = this.data.orders.find((o) => o.id === id);
    if (!order) throw new Error('No such order');
    if (!order.done) order.done = 'canceled';
    this.save();
  }

  async status(id: string) {
    const order = this.data.orders.find((o) => o.id === id);
    if (!order) throw new Error('No such order');
    return this.view(order);
  }

  async state(): Promise<BrokerState> {
    const positions = await Promise.all(Object.entries(this.data.positions).map(async ([symbol, p]) => {
      const book: Book = await this.markets.read({ id: '', kind: 'book', exchange: this.config.exchange, symbol });
      const mark = ((book.bids[0]?.[0] ?? p.entry) + (book.asks[0]?.[0] ?? p.entry)) / 2;
      return { symbol, amount: p.amount, entry: p.entry, mark, unrealizedUsd: p.amount * (mark - p.entry) * p.contractSize };
    }));
    return {
      balances: Object.entries(this.data.cash).filter(([, v]) => Math.abs(v) > 1e-12).map(([asset, total]) => ({ asset, total, free: this.free(asset) })),
      positions,
      open: this.data.orders.filter((o) => !o.done).map((o) => ({ exchangeId: o.id, symbol: o.symbol, side: o.side, amount: o.amount, filled: o.filled, price: o.price, time: o.time })),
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

  constructor(private config: AccountConfig, credentials: Record<string, string>, private markets: Markets) {
    this.ex = Markets.create(config.exchange, credentials);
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

  private async view(o: any): Promise<Placed> {
    const status = o.status === 'closed' ? 'filled' : o.status === 'canceled' || o.status === 'expired' ? 'canceled' : o.status === 'rejected' ? 'rejected' : 'open';
    const fees = [...(o.fees ?? []), ...(o.fee && !o.fees?.length ? [o.fee] : [])].filter((f: any) => f?.cost);
    let feeUsd = 0;
    for (const f of fees) feeUsd += f.cost * (await this.markets.usd(this.config.exchange, f.currency).catch(() => 0));
    return { exchangeId: String(o.id), status, filled: o.filled ?? 0, average: o.average ?? undefined, feeUsd };
  }

  async place(intent: OrderIntent) {
    const ex = await this.client();
    const params: Record<string, unknown> = {};
    if (intent.reduceOnly && intent.symbol.includes(':')) params.reduceOnly = true;
    if (intent.postOnly) params.postOnly = true;
    const prediction = Markets.isPrediction(this.config.exchange);
    const amount = prediction ? intent.amount : Number(ex.amountToPrecision(intent.symbol, intent.amount));
    // Some exchanges price a market buy by cost and need a reference price to work it out.
    const price = intent.price === undefined ? undefined : prediction ? intent.price : Number(ex.priceToPrecision(intent.symbol, intent.price));
    const placed = await ex.createOrder(intent.symbol, intent.type, intent.side, amount, price, params);
    if (placed.status && placed.filled !== undefined) return this.view(placed);
    try {
      return await this.status(placed.id, intent.symbol);
    } catch {
      return this.view({ ...placed, status: placed.status ?? 'open' });
    }
  }

  async cancel(id: string, symbol: string) {
    await (await this.client()).cancelOrder(id, symbol);
  }

  async status(id: string, symbol: string) {
    const ex = await this.client();
    if (ex.has.fetchOrder) return this.view(await ex.fetchOrder(id, symbol));
    const open = await ex.fetchOpenOrders(symbol);
    const found = open.find((o: any) => String(o.id) === id);
    if (found) return this.view(found);
    const trades = (await ex.fetchMyTrades(symbol)).filter((t: any) => String(t.order) === id);
    const filled = trades.reduce((s: number, t: any) => s + t.amount, 0);
    const cost = trades.reduce((s: number, t: any) => s + t.amount * t.price, 0);
    return this.view({ id, status: filled ? 'closed' : 'canceled', filled, average: filled ? cost / filled : undefined, fees: trades.map((t: any) => t.fee) });
  }

  async state(): Promise<BrokerState> {
    const ex = await this.client();
    const [balance, positions, open] = await Promise.all([
      ex.fetchBalance(),
      ex.has.fetchPositions ? ex.fetchPositions().catch(() => []) : [],
      this.openOrders(ex),
    ]);
    return {
      balances: Object.entries(balance.total ?? {}).filter(([, v]) => Number(v) > 0).map(([asset, total]) => ({ asset, total: Number(total), free: Number(balance.free?.[asset] ?? 0) })),
      positions: positions.filter((p: any) => Number(p.contracts)).map((p: any) => ({
        symbol: p.symbol ?? p.outcome,
        amount: Number(p.contracts) * (p.side === 'short' ? -1 : 1),
        entry: p.entryPrice ?? 0,
        mark: p.markPrice ?? p.entryPrice ?? 0,
        unrealizedUsd: p.unrealizedPnl ?? 0,
      })),
      open: open.map((o: any) => ({ exchangeId: String(o.id), symbol: o.symbol ?? o.outcome, side: o.side, amount: o.amount, filled: o.filled ?? 0, price: o.price, time: o.timestamp ?? Date.now() })),
    };
  }

  private async openOrders(ex: any): Promise<any[]> {
    if (!ex.has.fetchOpenOrders) return [];
    try {
      ex.options.warnOnFetchOpenOrdersWithoutSymbol = false;
      return await ex.fetchOpenOrders();
    } catch {
      return []; // some exchanges only list open orders per market; orders placed here are tracked anyway
    }
  }

  async close() {
    await this.ex.close?.();
  }
}
