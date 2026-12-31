import type { AccountView, Guard as GuardSettings, OrderRecord } from '../shared/types';
import type { BrokerState, OpenOrder, Placed } from './brokers';
import type { Ticker } from './markets';
import type { Store } from './store';

export const GUARD: GuardSettings = { on: true, pct: 3 };

/** Something happened to an open order or position, so somebody should look now. */
export interface GuardEvent {
  account: string;
  symbol: string;
  text: string;
  /** Worth telling the user at once, without waiting for the AI. */
  urgent?: boolean;
}

export interface GuardHooks {
  settings(): GuardSettings;
  records(): OrderRecord[];
  listen(exchange: string, symbol: string, onPrice: (t: Ticker) => void): () => void;
  status(account: string, order: OpenOrder): Promise<Placed>;
  happened(event: GuardEvent): void;
  /** Every change of a position, whoever made it. */
  position?(account: string, symbol: string, before: number, amount: number, entry?: number, price?: number): void;
  /** An order that is not in our own list has filled. */
  filledElsewhere?(account: string, order: OpenOrder, now: Placed): void;
}

/** What is remembered about one market on one account while something is open there. */
interface Held {
  account: string;
  exchange: string;
  symbol: string;
  /** The price when it was opened, or at the last event about it. Moves are measured from here. */
  base?: number;
  /** Signed size of the position, and how much of a change our own orders explain. */
  amount: number;
  flow: number;
  /** The exchange has not said yet what the position is. */
  unread?: boolean;
  entry?: number;
  leverage?: number;
  liquidation?: number;
  /** The highest danger level already reported: 0, 1 or 2. */
  danger: number;
}

interface Saved {
  held: Record<string, Held>;
  /** Orders this app did not send as such: exits attached to an entry, and orders from elsewhere. */
  others: Record<string, OpenOrder & { account: string }>;
}

/** An exchange can show a fill and the new position some seconds apart. */
const SETTLE = 12_000;
/** A list that comes back empty once is not proof that everything is closed. */
const GONE = 60_000;
const DANGER = [0.5, 0.75];
const SMALL_USD = 5;
const num = (v: number) => String(Number(v.toPrecision(7)));

/** How large a move is news. Options and prediction markets swing far more than what is behind them. */
export function isBig(symbol: string, base: number, now: number, pct: number) {
  if (!symbol.includes('/')) return Math.abs(now - base) * 100 >= Math.max(5, pct); // a prediction: cents on the dollar
  const option = /-[CP]$/.test(symbol);
  return Math.abs(now / base - 1) * 100 >= pct * (option ? 10 : 1) - 1e-9;
}

/** Share of the way from the entry to a forced close, or of the margin that is gone. */
export function lossShare(p: { amount: number; entry?: number; leverage?: number; liquidation?: number }, price: number) {
  if (!p.amount || !p.entry) return 0;
  const against = (p.amount > 0 ? p.entry - price : price - p.entry) / p.entry;
  const room = p.liquidation ? (p.amount > 0 ? p.entry - p.liquidation : p.liquidation - p.entry) / p.entry : 0;
  if (room > 0) return against / room;
  return (p.leverage ?? 1) > 1 ? against * p.leverage! : 0;
}

/**
 * Looks after everything that is open, on every account, day and night. It is plain code, so it costs nothing until
 * something happens, and it does not depend on the AI having set an alert.
 */
export class Guard {
  private data: Saved;
  private feeds = new Map<string, () => void>();
  private last = new Map<string, number>();
  private odd = new Map<string, number>();
  private gone = new Map<string, number>();
  private tries = new Map<string, number>();
  /** Orders this app cancels itself. Whoever did that knows already. */
  private ours = new Set<string>();

  constructor(private store: Store, private hooks: GuardHooks) {
    this.data = store.read<Saved>('guard.json', { held: {}, others: {} });
  }

  private save() {
    this.store.write('guard.json', this.data);
  }

  get anythingOpen() {
    return this.hooks.settings().on && (Object.keys(this.data.held).length > 0 || Object.keys(this.data.others).length > 0);
  }

  canceling(exchangeId: string) {
    this.ours.add(exchangeId);
  }

  /** Every fill the app knows of, so that a change in a position can be told from one that came from elsewhere. */
  flowed(account: string, symbol: string, signed: number) {
    const h = this.data.held[`${account}|${symbol}`];
    if (h) h.flow += signed;
  }

  /** An order that was resting has changed. The orders of strategies are left to their code. */
  order(before: { status: string; filled: number }, r: OrderRecord) {
    if (r.origin === 'strategy' || (!r.origin && r.source !== 'AI' && !r.source.startsWith('You'))) return;
    const what = `${r.side} ${r.type} order ${r.id} for ${num(r.amount)} ${r.symbol}`;
    const at = r.average ? ` at ${num(r.average)}` : '';
    let text = '';
    if (r.status === 'filled') text = `The ${what} has filled${at}.`;
    else if (r.status === 'open') text = r.filled > before.filled && !before.filled ? `The ${what} has started to fill: ${num(r.filled)}${at}.` : '';
    else if (r.status !== before.status && !this.ours.has(r.exchangeId ?? '')) text = `The ${what} was ${r.status}, and not by this app. ${r.filled ? `${num(r.filled)} had filled${at}.` : 'Nothing had filled.'}${r.error ? ` ${r.error}` : ''}`;
    if (text) this.tell(r.account, r.symbol, text);
  }

  private tell(account: string, symbol: string, text: string, urgent = false) {
    if (!this.hooks.settings().on) return;
    this.hooks.happened({ account, symbol, text, urgent });
  }

  /** Called after each reading of an account that worked. */
  seen(view: AccountView, state: BrokerState, now = Date.now()) {
    const before = JSON.stringify(this.data);
    const { id } = view;
    const mine = this.hooks.records().filter((r) => r.account === id);
    this.checkOthers(id, state.open, mine);

    const amounts = new Map<string, number>();
    for (const p of state.positions) amounts.set(p.symbol, (amounts.get(p.symbol) ?? 0) + p.amount);
    const coins = new Set(view.balances.filter((b) => b.usd >= SMALL_USD && b.total > 0).map((b) => b.asset));
    // Coins bought through the app count as open. What the user simply keeps on an exchange does not.
    const bought = mine.filter((r) => r.side === 'buy' && r.filled > 0 && !r.symbol.includes(':') && coins.has(r.symbol.includes('/') ? r.symbol.split('/')[0] : r.symbol)).map((r) => r.symbol);
    const open = new Set([...amounts.keys(), ...state.open.map((o) => o.symbol), ...mine.filter((r) => r.status === 'open').map((r) => r.symbol), ...bought]);

    for (const symbol of open) {
      const key = `${id}|${symbol}`;
      const p = state.positions.find((x) => x.symbol === symbol);
      const fresh = !this.data.held[key];
      const h = (this.data.held[key] ??= { account: id, exchange: view.exchange, symbol, amount: amounts.get(symbol) ?? 0, flow: 0, danger: 0, unread: state.positionsFailed || undefined });
      this.gone.delete(key);
      if (fresh && h.amount) this.hooks.position?.(id, symbol, 0, h.amount, p?.entry, p?.mark);
      if (!state.positionsFailed) Object.assign(h, { entry: p?.entry || undefined, leverage: p?.leverage, liquidation: p?.liquidation });
      this.follow(key, h);
    }
    for (const [key, h] of Object.entries(this.data.held)) {
      if (h.account !== id) continue;
      const was = h.amount;
      if (!state.positionsFailed) this.compare(key, h, amounts.get(h.symbol) ?? 0, now);
      if (h.amount !== was) this.hooks.position?.(id, h.symbol, was, h.amount, h.entry, this.last.get(key));
      if (open.has(h.symbol) || state.positionsFailed || this.odd.has(key)) continue;
      if (!this.gone.has(key)) this.gone.set(key, now);
      if (now - this.gone.get(key)! >= GONE) this.forget(key);
    }
    if (JSON.stringify(this.data) !== before) this.save();
  }

  /** A position that changed without an order of ours: a stop at the exchange, a forced close, or the user elsewhere. */
  private compare(key: string, h: Held, amount: number, now: number) {
    if (h.unread) {
      h.amount = amount;
      h.flow = 0;
      h.unread = undefined;
      return;
    }
    const strange = amount - h.amount - h.flow;
    if (Math.abs(strange) <= Math.max(Math.abs(amount), Math.abs(h.amount), Math.abs(h.flow)) * 1e-3) {
      if (Math.sign(amount) !== Math.sign(h.amount)) h.danger = 0;
      h.amount = amount;
      h.flow = 0;
      this.odd.delete(key);
      return;
    }
    if (!this.odd.has(key)) this.odd.set(key, now);
    if (now - this.odd.get(key)! < SETTLE) return;
    this.odd.delete(key);
    // Nothing moved: a spot fill, which makes no position, or a fill that the first reading already held.
    if (amount === h.amount) {
      h.flow = 0;
      return;
    }
    const name = (v: number) => (v ? `${v > 0 ? 'long' : 'short'} ${num(Math.abs(v))}` : 'nothing');
    this.tell(h.account, h.symbol, amount
      ? `The ${h.symbol} position is now ${name(amount)}. By this app's own orders it should be ${name(h.amount + h.flow)}, so something else changed it.`
      : `The ${h.symbol} position is closed, and no order sent by this app did it. It was ${name(h.amount + h.flow)}. A stop or target at the exchange, a forced close or a trade made elsewhere can do that.`, !amount);
    if (Math.sign(amount) !== Math.sign(h.amount)) h.danger = 0;
    h.amount = amount;
    h.flow = 0;
  }

  private checkOthers(account: string, open: OpenOrder[], mine: OrderRecord[]) {
    const known = new Set(mine.map((r) => r.exchangeId));
    const listed = new Set(open.map((o) => o.exchangeId));
    for (const o of open) if (!known.has(o.exchangeId)) this.data.others[`${account}|${o.exchangeId}`] = { ...o, account };
    for (const [key, o] of Object.entries(this.data.others)) {
      if (o.account !== account || listed.has(o.exchangeId)) continue;
      if (known.has(o.exchangeId)) delete this.data.others[key];
      else void this.settle(key, o);
    }
  }

  /** It left the list of open orders. Ask what became of it, because an unreadable list looks the same. */
  private async settle(key: string, o: Saved['others'][string]) {
    if (this.tries.get(key) === -1) return;
    const tried = this.tries.get(key) ?? 0;
    this.tries.set(key, -1);
    const now = await this.hooks.status(o.account, o).catch(() => undefined);
    this.tries.set(key, tried + 1);
    if (now?.status === 'open' || (!now && tried < 10)) return;
    this.tries.delete(key);
    if (!this.data.others[key]) return;
    delete this.data.others[key];
    this.save();
    if (!now) return;
    const filled = now.filled - o.filled;
    if (filled > 0) this.hooks.filledElsewhere?.(o.account, o, now);
    if (filled > 0) this.flowed(o.account, o.symbol, o.side === 'buy' ? filled : -filled);
    const kind = o.protective ? 'stop or target' : `${o.type} order`;
    const what = `The ${o.side} ${kind} for ${num(o.amount)} ${o.symbol}${o.stopLossPrice ?? o.triggerPrice ?? o.takeProfitPrice ? ` waiting for ${o.stopLossPrice ?? o.triggerPrice ?? o.takeProfitPrice}` : o.price ? ` at ${o.price}` : ''}`;
    if (now.status === 'filled' || filled > 0) this.tell(o.account, o.symbol, `${what} has filled${now.average ? ` at ${num(now.average)}` : ''}.`, true);
    else if (!this.ours.has(o.exchangeId)) this.tell(o.account, o.symbol, `${what} is gone without filling (${now.status}). Check that what it protected is still protected.`);
  }

  private follow(key: string, h: Held) {
    if (!this.hooks.settings().on) {
      // Counting from an old price when it is switched on again would be a false alarm.
      this.feeds.get(key)?.();
      this.feeds.delete(key);
      h.base = undefined;
      return;
    }
    if (this.feeds.has(key)) return;
    this.feeds.set(key, () => {});
    this.feeds.set(key, this.hooks.listen(h.exchange, h.symbol, (t) => t.last && this.price(key, t.last)));
  }

  price(key: string, price: number) {
    const h = this.data.held[key];
    const { on, pct } = this.hooks.settings();
    if (!h || !on) return;
    this.last.set(key, price);
    if (!h.base) {
      h.base = price;
      this.save();
    }
    const base = h.base;
    const share = lossShare(h, price);
    const level = DANGER.filter((d) => share >= d - 1e-9).length;
    const big = isBig(h.symbol, base, price, pct);
    if (level > h.danger) {
      h.danger = level;
      h.base = price;
      this.tell(h.account, h.symbol, `The ${h.symbol} position (${h.amount > 0 ? 'long' : 'short'} ${num(Math.abs(h.amount))}, entry ${num(h.entry!)}) has gone ${Math.round(share * 100)}% of the way ${h.liquidation ? `to its liquidation at ${num(h.liquidation)}` : 'to losing all its margin'}. The price is ${num(price)}.`, true);
      this.save();
    } else if (big) {
      h.base = price;
      this.tell(h.account, h.symbol, `${h.symbol} moved ${price > base ? '+' : ''}${((price / base - 1) * 100).toFixed(2)}%, from ${num(base)} to ${num(price)}, while you have ${h.amount ? `a position there (${h.amount > 0 ? 'long' : 'short'} ${num(Math.abs(h.amount))}${h.entry ? `, entry ${num(h.entry)}` : ''})` : 'an order or coins there'}.`);
      this.save();
    } else if (h.danger && share < DANGER[0] * 0.6) {
      h.danger = 0;
      this.save();
    }
  }

  private forget(key: string) {
    this.feeds.get(key)?.();
    this.feeds.delete(key);
    delete this.data.held[key];
    for (const m of [this.last, this.odd, this.gone]) m.delete(key);
  }

  /** The user took the account out of the app. */
  removed(account: string) {
    for (const [key, h] of Object.entries(this.data.held)) if (h.account === account) this.forget(key);
    for (const [key, o] of Object.entries(this.data.others)) if (o.account === account) delete this.data.others[key];
    this.save();
  }

  watches(account: string) {
    return Object.values(this.data.held).some((h) => h.account === account);
  }

  close() {
    for (const stop of this.feeds.values()) stop();
  }
}
