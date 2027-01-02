import { patch, type Level, type RecordingHeader } from '../shared/recording';
import { conditionsOf, isExit, isWaiting, readIntent } from '../shared/order';
import type { InputSpec, OrderIntent, OrderSupport, ReplayResult, Side } from '../shared/types';
import { walkBook } from './brokers';
import type { Candle } from './markets';
import { checkShape, checkTriggers } from './orders';
import type { Reader } from './recorder';
import { Sandbox, type TickOutput } from './sandbox';
import { exitWaits, fired, levelOf, waitsOf, type Wait } from './triggers';

const STABLE = new Set(['USD', 'USDT', 'USDC', 'DAI', 'FDUSD', 'TUSD', 'PYUSD', 'USDE', 'USDG', 'PUSD', 'BUSD']);
/** The live app refuses a book older than this, so the replay does too. */
const STALE_MS = 60_000;
const EPS = 1e-12;
const MAX_RUN_MS = 5 * 60_000;

export interface ReplayInput {
  code: string;
  params: Record<string, unknown>;
  inputs: InputSpec[];
  everySeconds: number;
  /** One per market, by "exchange|symbol". */
  readers: Map<string, Reader>;
  /** Closed candles for candle inputs, by input id, starting early enough to fill the first tick. */
  candles: Map<string, { rows: Candle[]; step: number }>;
  accounts: { name: string; exchange: string; maxOrderUsd?: number; start?: Record<string, number> }[];
  from: number;
  to: number;
  delayMs: number;
  signal?: AbortSignal;
}

interface Resting {
  id: string;
  intent: OrderIntent;
  symbol: string;
  side: Side;
  type: OrderIntent['type'];
  amount: number;
  price?: number;
  filled: number;
  reduceOnly?: boolean;
  postOnly?: boolean;
  sent: number;
  /** Middle price when the strategy decided, to measure what the delay and the depth cost. */
  mid: number;
  group: number;
  /** Size that was in the queue before us at our price. Unknown until it can be seen. */
  ahead?: number;
  /** Resting in the book. */
  live: boolean;
  /** Held by the exchange until the market reaches a price. */
  waits?: Wait[];
}

interface Account {
  name: string;
  exchange: string;
  maxOrderUsd?: number;
  cash: Record<string, number>;
  positions: Record<string, { amount: number; entry: number }>;
  orders: Resting[];
}

/** One market as the recording shows it, plus what our own orders took from it. */
class Market {
  bids: Level[] = [];
  asks: Level[] = [];
  known = false;
  updated = 0;
  last = 0;
  funding?: { rate: number; next?: number; mark?: number; hours: number };
  private taken = new Map<string, number>();

  constructor(readonly key: string, readonly header: RecordingHeader) {}

  get mid() {
    const [b, a] = [this.bids[0]?.[0], this.asks[0]?.[0]];
    return b !== undefined && a !== undefined ? (b + a) / 2 : (b ?? a ?? this.last);
  }

  snapshot(bids: Level[], asks: Level[]) {
    this.bids = bids;
    this.asks = asks;
    this.taken.clear();
    this.known = true;
  }

  delta(bids: Level[], asks: Level[]) {
    if (!this.known) return;
    for (const [p] of bids) this.taken.delete(`bids${p}`);
    for (const [p] of asks) this.taken.delete(`asks${p}`);
    patch('bids', this.bids, bids);
    patch('asks', this.asks, asks);
  }

  /** What is left for us. A level we already took stays taken until the recording shows it changing. */
  available(side: 'bids' | 'asks'): Level[] {
    if (!this.taken.size) return this[side];
    return this[side].map(([p, a]): Level => [p, Math.max(0, a - (this.taken.get(`${side}${p}`) ?? 0))]).filter(([, a]) => a > EPS);
  }

  take(side: 'bids' | 'asks', amount: number) {
    for (const [p, a] of this.available(side)) {
      if (amount <= EPS) return;
      const n = Math.min(a, amount);
      this.taken.set(`${side}${p}`, (this.taken.get(`${side}${p}`) ?? 0) + n);
      amount -= n;
    }
  }

  sizeAt(side: 'bids' | 'asks', price: number): number | undefined {
    const levels = this[side];
    const level = levels.find(([p]) => p === price);
    if (level) return level[1];
    const worst = levels.at(-1)?.[0];
    // Inside the recorded range and not listed means nobody is there. Beyond it we cannot know.
    return worst === undefined || (side === 'bids' ? price < worst : price > worst) ? undefined : 0;
  }
}

/** Refuse what cannot be simulated instead of quietly treating it as something else. */
const KNOWN = new Set(['account', 'symbol', 'side', 'type', 'amount', 'price', 'reduceOnly', 'postOnly', 'reason', 'triggerPrice', 'triggerDirection', 'stopLossPrice', 'takeProfitPrice', 'trailingPercent', 'trailingAmount', 'trailingTriggerPrice', 'stopLoss', 'takeProfit', 'timeInForce', 'leverage', 'marginMode']);
const SUPPORT: OrderSupport = { market: 'swap', known: false, trigger: true, stopLoss: true, takeProfit: true, both: true, attached: true, trailing: true, iceberg: false, timeInForce: ['IOC', 'FOK'], leverage: false, marginMode: true };
function intentsOf(out: TickOutput): OrderIntent[] {
  return out.orders.slice(0, 10).map((o) => {
    if (o.side !== 'buy' && o.side !== 'sell') throw new Error(`An order has side "${o.side}". Use "buy" or "sell".`);
    const extra = Object.keys(o).find((k) => !KNOWN.has(k) && o[k] !== undefined && o[k] !== null && o[k] !== false);
    if (extra) throw new Error(`Recordings cannot replay an order with "${extra}"`);
    const intent = readIntent(o);
    if (intent.leverage !== undefined && intent.leverage !== 1) throw new Error('Replays hold perpetuals at 1x, so they cannot test leverage');
    if (intent.timeInForce === 'GTD') throw new Error('Recordings cannot replay an order that expires (GTD). Cancel it from the strategy instead.');
    if (intent.type === 'limit' && !(intent.price! > 0)) throw new Error('A limit order needs a price');
    checkShape(intent, SUPPORT, 1);
    return intent;
  });
}

type Outcome = Omit<ReplayResult, 'version' | 'final' | 'tries' | 'heldBackFrom' | 'markets'>;

/**
 * Runs a strategy against recorded order books and trades, in the order they arrived.
 *
 * - Orders and cancels reach the exchange `delayMs` after the strategy decides, and meet the book of that moment.
 * - Taker orders walk the recorded sizes and pay the taker fee. The same size cannot be taken twice.
 * - Resting orders wait behind the size already at their price. They fill from recorded trades, at the maker fee.
 * - Stops, targets and trailing stops wait at the exchange. They fire without delay when the middle price reaches them.
 * - While a recording has a gap, the strategy does not run, as it would not live.
 */
export async function runReplay(input: ReplayInput): Promise<Outcome> {
  const { from, to, delayMs, inputs } = input;
  const warnings: string[] = [];
  const markets = new Map<string, Market>();
  for (const [key, reader] of input.readers) {
    await reader.load();
    if (!reader.header) throw new Error(`Nothing is recorded for ${key.replace('|', ' ')} in this period`);
    if (reader.header.market.inverse) throw new Error(`${reader.header.symbol} is settled in the coin itself. Replays cover spot and contracts settled in a stablecoin.`);
    if (reader.header.market.type === 'option') throw new Error(`${reader.header.symbol} is an option. Replays cover spot, perpetuals and futures.`);
    markets.set(key, new Market(key, reader.header));
  }
  const readers = [...input.readers].map(([key, reader]) => ({ market: markets.get(key)!, reader }));
  const feeOf = (m: Market, kind: 'taker' | 'maker') => m.header.market[kind] ?? 0.001;
  if ([...markets.values()].some((m) => m.header.market.taker === undefined)) warnings.push('One exchange did not state its fee, so 0.1% was used there.');
  if ([...markets.values()].some((m) => !m.header.channels.includes('trades'))) warnings.push('One market has no recorded trades, so resting orders there fill only when the other side of the book crosses their price.');

  const usd = (asset: string): number | undefined => {
    if (STABLE.has(asset)) return 1;
    for (const m of markets.values()) if (m.header.market.base === asset && STABLE.has(m.header.market.quote) && m.mid) return m.mid;
    return undefined;
  };
  const accounts: Account[] = input.accounts.map((a) => {
    const own = [...markets.values()].filter((m) => m.header.exchange === a.exchange).map((m) => m.header.market.settle ?? m.header.market.quote);
    return { name: a.name, exchange: a.exchange, maxOrderUsd: a.maxOrderUsd, cash: { ...(a.start ?? Object.fromEntries(own.map((q) => [q, 10_000]))) }, positions: {}, orders: [] };
  });
  const begin = accounts.map((a) => ({ ...a.cash }));

  const count = { sent: 0, filled: 0, partlyFilled: 0, rejected: 0, canceled: 0 };
  const rejections: Record<string, number> = {};
  const metrics: Record<string, { min: number; max: number; sum: number; n: number; last: number }> = {};
  const log: string[] = [];
  let takerUsd = 0;
  let makerUsd = 0;
  let feesUsd = 0;
  let fundingUsd = 0;
  let slipCost = 0;
  let beyond = 0;
  let nextId = 0;
  let group = 0;
  const groups = new Map<number, { size: number; rejected: number; time: number }>();
  /** Orders and cancels on their way to the exchange, in sending order. */
  const wire: { at: number; run(): void }[] = [];
  let now = from;

  const marketOf = (a: Account, symbol: string) => markets.get(`${a.exchange}|${symbol}`);
  const reject = (a: Account, o: Resting, why: string) => {
    a.orders = a.orders.filter((x) => x !== o);
    count.rejected++;
    groups.get(o.group)!.rejected++;
    rejections[why] = (rejections[why] ?? 0) + 1;
  };
  /** An order that was accepted earlier and now cannot trade. */
  const drop = (a: Account, o: Resting, why?: string) => {
    a.orders = a.orders.filter((x) => x !== o);
    count.canceled++;
    if (why) rejections[why] = (rejections[why] ?? 0) + 1;
    if (o.filled) attach(a, o);
  };
  /** The stop and target that came with an entry start once it is done, for the amount that filled. */
  const attach = (a: Account, o: Resting) => {
    const exits = exitWaits(o.intent);
    if (!exits) return;
    const { account, symbol, stopLoss, takeProfit } = o.intent;
    const intent: OrderIntent = { account, symbol, side: exits.side, type: 'market', amount: o.filled, stopLossPrice: stopLoss?.triggerPrice, takeProfitPrice: takeProfit?.triggerPrice, reduceOnly: marketOf(a, symbol)!.header.market.contract || undefined };
    a.orders.push({ id: `replay_${++nextId}`, intent, symbol, side: exits.side, type: 'market', amount: o.filled, filled: 0, reduceOnly: intent.reduceOnly, sent: now, mid: o.mid, group: o.group, live: false, waits: exits.waits });
    count.sent++;
  };
  const closable = (a: Account, o: Resting) => {
    const p = a.positions[o.symbol];
    return p && (o.side === 'sell') === p.amount > 0 ? Math.abs(p.amount) : 0;
  };
  const free = (a: Account, asset: string, except?: Resting) => {
    let locked = 0;
    for (const o of a.orders) {
      const m = marketOf(a, o.symbol)!.header.market;
      if (o === except || !o.live || m.contract) continue;
      if (o.side === 'buy' && m.quote === asset) locked += (o.amount - o.filled) * o.price!;
      if (o.side === 'sell' && m.base === asset) locked += o.amount - o.filled;
    }
    return (a.cash[asset] ?? 0) - locked;
  };

  const fill = (a: Account, m: Market, o: Resting, amount: number, price: number, kind: 'taker' | 'maker') => {
    const info = m.header.market;
    const size = info.contract ? info.contractSize : 1;
    const sign = o.side === 'buy' ? 1 : -1;
    const value = amount * price * size;
    const fee = value * feeOf(m, kind);
    const money = info.settle ?? info.quote;
    if (info.contract) {
      const p = (a.positions[o.symbol] ??= { amount: 0, entry: 0 });
      const closing = p.amount && Math.sign(p.amount) !== sign ? Math.min(Math.abs(p.amount), amount) : 0;
      a.cash[money] = (a.cash[money] ?? 0) + closing * (price - p.entry) * Math.sign(p.amount) * size - fee;
      const opening = amount - closing;
      const before = Math.abs(p.amount) - closing;
      p.amount += sign * amount;
      if (opening > 0) p.entry = closing ? price : (before * p.entry + opening * price) / (before + opening);
      if (Math.abs(p.amount) < EPS) delete a.positions[o.symbol];
    } else {
      a.cash[info.base] = (a.cash[info.base] ?? 0) + sign * amount;
      a.cash[money] = (a.cash[money] ?? 0) - sign * value - fee;
      if (Math.abs(a.cash[info.base]) < EPS) delete a.cash[info.base];
    }
    const rate = usd(money) ?? 0;
    feesUsd += fee * rate;
    if (kind === 'taker') {
      takerUsd += value * rate;
      if (o.mid) slipCost += sign * (price - o.mid) * amount * size * rate;
    } else makerUsd += value * rate;
    if (!o.filled) count.partlyFilled++;
    o.filled += amount;
    if (o.filled >= o.amount - EPS) {
      count.partlyFilled--;
      count.filled++;
      a.orders = a.orders.filter((x) => x !== o);
      attach(a, o);
    }
  };

  /** Resting orders fill at their own price, and only up to the size that reached them. */
  const fillResting = (a: Account, m: Market, o: Resting, amount: number) => {
    let n = Math.min(amount, o.amount - o.filled);
    if (o.reduceOnly) {
      n = Math.min(n, closable(a, o));
      if (n <= EPS) {
        drop(a, o);
        return 0;
      }
    }
    if (n > EPS) fill(a, m, o, n, o.price!, 'maker');
    return n;
  };

  const arrive = (a: Account, o: Resting) => {
    if (!a.orders.includes(o)) return; // canceled while on its way
    const m = marketOf(a, o.symbol)!;
    if (!m.known) return reject(a, o, 'the recording has a gap at that moment');
    if (!isWaiting(o.intent)) return execute(a, m, o, true);
    const info = m.header.market;
    try {
      checkTriggers(o.intent, m.mid);
    } catch {
      return reject(a, o, 'its trigger price was already passed');
    }
    if (isExit(o.intent)) {
      const held = info.contract ? closable(a, o) : o.side === 'sell' ? (a.cash[info.base] ?? 0) : 0;
      if (held < o.amount * 0.999) return reject(a, o, 'a stop or target, but nothing that large is held');
      o.reduceOnly = info.contract || undefined;
    } else if (a.maxOrderUsd !== undefined && !o.reduceOnly) {
      const at = o.price ?? o.intent.triggerPrice ?? o.intent.trailingTriggerPrice ?? m.mid;
      if (o.amount * at * (info.contract ? info.contractSize : 1) * (usd(info.settle ?? info.quote) ?? 1) > a.maxOrderUsd) return reject(a, o, `above the account's limit of $${a.maxOrderUsd} an order`);
    }
    o.waits = waitsOf(o.intent, m.mid);
  };

  /** `strict` is a new order, which is refused whole when it cannot be done. A triggered one does what it can. */
  const execute = (a: Account, m: Market, o: Resting, strict: boolean) => {
    const refuse = strict ? reject : drop;
    const info = m.header.market;
    const size = info.contract ? info.contractSize : 1;
    const against = o.side === 'buy' ? 'asks' : 'bids';
    const position = a.positions[o.symbol];
    if (o.reduceOnly && info.contract) {
      const most = closable(a, o);
      if (!most) return refuse(a, o, 'reduceOnly, but there is no position to reduce');
      o.amount = Math.min(o.amount, most);
    } else if (!strict && !info.contract && o.side === 'sell') {
      o.amount = Math.min(o.amount, Math.max(free(a, info.base, o), 0));
      if (o.amount <= EPS) return refuse(a, o, `triggered, but no ${info.base} was left to sell`);
    }
    const found = walkBook(m.available(against), o.amount, o.price, o.side);
    if (o.postOnly && found.filled > 0) return refuse(a, o, 'postOnly, but it would have taken liquidity');
    const visible = found.filled;
    if (o.intent.timeInForce === 'FOK' && visible < o.amount * 0.999) return drop(a, o, 'FOK, but the book could not fill it whole');
    if (o.type === 'market' && visible < o.amount * 0.999) {
      if (strict) return refuse(a, o, 'larger than the recorded depth');
      // A stop has to get out, so what the recording does not show is taken a little worse than its last level.
      const last = (m[against].at(-1)?.[0] ?? m.mid) * (o.side === 'buy' ? 1.01 : 0.99);
      found.average = (found.average * visible + last * (o.amount - visible)) / o.amount;
      found.filled = o.amount;
      beyond++;
    }
    const worst = o.price ? Math.max(o.price, found.average) : found.average;
    const money = info.settle ?? info.quote;
    const value = o.amount * worst * size;
    if (strict && a.maxOrderUsd !== undefined && !o.reduceOnly && value * (usd(money) ?? 1) > a.maxOrderUsd) return refuse(a, o, `above the account's limit of $${a.maxOrderUsd} an order`);
    if (!info.contract) {
      const [asset, need] = o.side === 'buy' ? [info.quote, value * (1 + feeOf(m, 'taker'))] : [info.base, o.amount];
      if (free(a, asset, o) + 1e-9 < need) return refuse(a, o, `not enough ${asset}`);
    } else if (!o.reduceOnly) {
      const reducing = position && Math.sign(position.amount) !== (o.side === 'buy' ? 1 : -1) && Math.abs(position.amount) >= o.amount;
      const held = Object.entries(a.positions).reduce((sum, [s, p]) => sum + Math.abs(p.amount * p.entry * (marketOf(a, s)?.header.market.contractSize ?? 1)), 0);
      if (!reducing && (a.cash[money] ?? 0) - held < value) return refuse(a, o, `not enough ${money} margin`);
    }
    if (found.filled > 0) {
      m.take(against, visible);
      fill(a, m, o, found.filled, found.average, 'taker');
    }
    if (!a.orders.includes(o)) return;
    if (o.type === 'market') { // within 0.1% of its size
      a.orders = a.orders.filter((x) => x !== o);
      attach(a, o);
    } else if (o.intent.timeInForce === 'IOC') drop(a, o);
    else {
      o.live = true;
      o.ahead = m.sizeAt(o.side === 'buy' ? 'bids' : 'asks', o.price!);
    }
  };

  const afterBook = (m: Market) => {
    for (const a of accounts) {
      if (a.exchange !== m.header.exchange) continue;
      for (const o of [...a.orders]) {
        if (o.symbol !== m.header.symbol || !a.orders.includes(o)) continue;
        if (o.waits) {
          if (o.reduceOnly && !closable(a, o)) {
            drop(a, o);
            continue;
          }
          const hit = m.bids[0] && m.asks[0] ? fired(o.waits, m.mid, m.mid) : undefined;
          if (!hit) continue;
          o.mid = levelOf(hit)!;
          o.waits = undefined;
          o.price = hit.limit;
          o.type = hit.limit === undefined ? 'market' : 'limit';
          execute(a, m, o, false);
          continue;
        }
        if (!o.live) continue;
        const [own, against] = o.side === 'buy' ? (['bids', 'asks'] as const) : (['asks', 'bids'] as const);
        const crossed = m.available(against).filter(([p]) => (o.side === 'buy' ? p < o.price! : p > o.price!)).reduce((n, [, s]) => n + s, 0);
        if (crossed > EPS) {
          const n = fillResting(a, m, o, crossed);
          m.take(against, n);
        }
        const size = m.sizeAt(own, o.price!);
        // Cancels behind us look the same as cancels ahead, so assume they were behind until the level is smaller than our queue.
        if (size !== undefined) o.ahead = o.ahead === undefined ? size : Math.min(o.ahead, size);
      }
    }
  };

  const onTrade = (m: Market, price: number, amount: number, taker: 'b' | 's' | null) => {
    m.last = price;
    for (const a of accounts) {
      if (a.exchange !== m.header.exchange) continue;
      let left = amount;
      // The best price is served first.
      const mine = a.orders.filter((o) => o.live && o.symbol === m.header.symbol && (o.side === 'buy' ? taker !== 'b' && price <= o.price! : taker !== 's' && price >= o.price!));
      mine.sort((x, y) => (x.side === 'buy' ? y.price! - x.price! : x.price! - y.price!));
      for (const o of mine) {
        if (left <= EPS) break;
        if (price === o.price) {
          if (o.ahead === undefined) continue; // our place in the queue cannot be known here
          const ahead = Math.min(o.ahead, left);
          o.ahead -= ahead;
          left -= ahead;
        }
        if (left > EPS) left -= fillResting(a, m, o, left);
      }
    }
  };

  const payFunding = (m: Market) => {
    const f = m.funding!;
    const info = m.header.market;
    for (const a of accounts) {
      const p = a.exchange === m.header.exchange ? a.positions[m.header.symbol] : undefined;
      if (!p) continue;
      const paid = p.amount * (f.mark ?? m.mid) * info.contractSize * f.rate;
      const money = info.settle ?? info.quote;
      a.cash[money] = (a.cash[money] ?? 0) - paid;
      fundingUsd -= paid * (usd(money) ?? 0);
    }
    f.next = undefined;
  };

  const worth = (cash: Record<string, number>, a?: Account) => {
    let sum = 0;
    for (const [asset, n] of Object.entries(cash)) {
      if (!n) continue;
      const rate = usd(asset);
      if (rate === undefined) throw new Error(`${asset} cannot be valued in dollars from these recordings. Record ${asset}/USDT as well.`);
      sum += n * rate;
    }
    for (const [symbol, p] of Object.entries(a?.positions ?? {})) {
      const m = marketOf(a!, symbol)!;
      sum += p.amount * (m.mid - p.entry) * m.header.market.contractSize * (usd(m.header.market.settle ?? m.header.market.quote) ?? 1);
    }
    return sum;
  };
  const total = () => accounts.reduce((sum, a) => sum + worth(a.cash, a), 0);
  const untouched = () => begin.reduce((sum, cash) => sum + worth(cash), 0);

  const needed = inputs.filter((i) => i.kind !== 'candles').map((i) => markets.get(`${i.exchange}|${i.symbol}`)!);
  const box = await Sandbox.create(input.code);
  const step = Math.max(1, input.everySeconds) * 1000;
  const equity: [number, number][] = [];
  const sampleMs = Math.max(step, (to - from) / 2000);
  let startUsd: number | undefined;
  let startHold = 0;
  let peak = 0;
  let maxDrawdownPct = 0;
  let sampled = 0;
  let ticks = 0;
  let skipped = 0;
  const series = [...input.candles].map(([id, c]) => ({ id, ...c, at: 0, limit: inputs.find((i) => i.id === id)?.limit ?? 200 }));

  const tick = () => {
    ticks++;
    if (needed.some((m) => !m.known || now - m.updated > STALE_MS || !m.mid)) {
      skipped++;
      return;
    }
    if (accounts.length && startUsd === undefined) {
      if ([...markets.values()].some((m) => !m.mid)) return void skipped++;
      startUsd = peak = total();
      startHold = untouched();
    }
    const data: Record<string, unknown> = {};
    for (const i of inputs) {
      const m = markets.get(`${i.exchange}|${i.symbol}`)!;
      if (i.kind === 'book') data[i.id] = { bids: m.bids, asks: m.asks, time: m.updated };
      if (i.kind === 'ticker') data[i.id] = { last: m.last || m.mid, bid: m.bids[0]?.[0], ask: m.asks[0]?.[0], time: m.updated };
      if (i.kind === 'funding') {
        const f = m.funding;
        const hours = f?.hours ?? 8;
        data[i.id] = { rate: f?.rate ?? 0, hours, annualPct: (f?.rate ?? 0) * (24 / hours) * 365 * 100, next: f?.next, mark: f?.mark ?? m.mid };
      }
    }
    const upto = Object.fromEntries(series.map((c) => {
      while (c.at < c.rows.length && c.rows[c.at][0] + c.step <= now) c.at++;
      return [c.id, c.at];
    }));
    const view = Object.fromEntries(accounts.map((a) => [a.name, {
      exchange: a.exchange,
      equityUsd: worth(a.cash, a),
      balances: Object.fromEntries(Object.entries(a.cash).map(([asset, n]) => [asset, { free: free(a, asset), total: n }])),
      positions: Object.fromEntries(Object.entries(a.positions).map(([s, p]) => [s, { ...p, mark: marketOf(a, s)!.mid }])),
      openOrders: a.orders.map((o) => ({ id: o.id, symbol: o.symbol, side: o.side, type: o.type, amount: o.amount, price: o.price, filled: o.filled, ...conditionsOf(o.intent) })),
    }]));
    const out = box.replay({ now, params: input.params, data, accounts: view, upto });
    for (const line of out.log) if (log.push(`${new Date(now).toISOString().slice(11, 19)} ${line}`) > 30) log.shift();
    for (const [k, v] of Object.entries(out.metrics).slice(0, 24)) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const x = (metrics[k.slice(0, 40)] ??= { min: v, max: v, sum: 0, n: 0, last: v });
      x.min = Math.min(x.min, v);
      x.max = Math.max(x.max, v);
      x.sum += v;
      x.n++;
      x.last = v;
    }
    for (const id of out.cancel.slice(0, 20).map(String)) {
      wire.push({ at: now + delayMs, run: () => {
        for (const a of accounts) {
          const o = a.orders.find((x) => x.id === id);
          if (o) drop(a, o);
        }
      } });
    }
    const intents = intentsOf(out);
    if (!intents.length) return;
    group++;
    groups.set(group, { size: intents.length, rejected: 0, time: now });
    for (const o of intents) {
      const a = accounts.find((x) => x.name.toLowerCase() === o.account.toLowerCase());
      if (!a) throw new Error(`Order for "${o.account}", which is not one of this strategy's accounts`);
      const m = marketOf(a, o.symbol);
      if (!m) throw new Error(`Order for ${o.symbol} on ${a.exchange}, which is not one of this strategy's recorded markets`);
      if (!(o.amount > 0) || !Number.isFinite(o.amount)) throw new Error(`Order for ${o.symbol} with amount ${o.amount}`);
      const order: Resting = { id: `replay_${++nextId}`, intent: o, symbol: o.symbol, side: o.side, type: o.type, amount: o.amount, price: o.price, filled: 0, reduceOnly: o.reduceOnly, postOnly: o.postOnly, sent: now, mid: m.mid, group, live: false };
      a.orders.push(order);
      count.sent++;
      wire.push({ at: now + delayMs, run: () => arrive(a, order) });
    }
  };

  const sample = () => {
    if (startUsd === undefined || [...markets.values()].some((m) => !m.mid)) return;
    const v = total();
    peak = Math.max(peak, v);
    maxDrawdownPct = Math.max(maxDrawdownPct, (1 - v / peak) * 100);
    if (now - sampled < sampleMs) return;
    sampled = now;
    equity.push([now, v]);
  };

  const deadline = Date.now() + MAX_RUN_MS;
  let slice = Date.now();
  let nextTick = from;
  try {
    box.load(Object.fromEntries(series.map((c) => [c.id, { limit: c.limit, rows: c.rows }])));
    for (;;) {
      // Give live strategies and the screen a turn.
      if (Date.now() - slice > 15) {
        input.signal?.throwIfAborted();
        if (Date.now() > deadline) throw new Error('The replay took longer than 5 minutes. Use fewer hours or a larger everySeconds.');
        await new Promise((r) => setImmediate(r));
        slice = Date.now();
      }
      let first: (typeof readers)[number] | undefined;
      for (const r of readers) {
        if (!r.reader.head) await r.reader.load();
        if (r.reader.head && (!first || r.reader.head[1] < first.reader.head![1])) first = r;
      }
      const t = first?.reader.head?.[1] ?? Infinity;
      const arrival = wire[0]?.at ?? Infinity;
      if (Math.min(t, arrival, nextTick) > to) break;
      if (t <= arrival && t <= nextTick) {
        const { market: m, reader } = first!;
        const row = reader.head!;
        reader.next();
        now = Math.max(now, t);
        if (m.funding?.next && t >= m.funding.next) payFunding(m);
        switch (row[0]) {
          case 's': m.snapshot(row[4], row[5]); m.updated = t; afterBook(m); break;
          case 'd': m.delta(row[4], row[5]); if (m.known) { m.updated = t; afterBook(m); } break;
          case 't': onTrade(m, row[4], row[5], row[6]); break;
          case 'f': if (!m.funding?.next || !row[4] || row[4] >= m.funding.next) m.funding = { rate: row[3], next: row[4] ?? undefined, mark: row[5] ?? undefined, hours: row[6] ?? 8 }; break;
          case 'g': m.known = false; for (const a of accounts) for (const o of a.orders) if (a.exchange === m.header.exchange && o.symbol === m.header.symbol) o.ahead = undefined; break;
        }
      } else if (arrival <= nextTick) {
        now = arrival;
        wire.shift()!.run();
      } else {
        now = nextTick;
        nextTick += step;
        tick();
        sample();
      }
    }
  } finally {
    box.dispose();
  }

  now = to;
  sampled = 0;
  sample();
  const ran = ticks - skipped;
  if (!ran) throw new Error('The recordings have no moment in this period with every market known. Record these markets at the same time.');
  if (skipped / ticks > 0.05) warnings.push(`The strategy could not run ${((skipped / ticks) * 100).toFixed(0)}% of the time, because a recording had a gap or an order book had not changed for a minute.`);
  const broken = [...groups.values()].filter((g) => g.size > 1 && g.rejected > 0 && g.rejected < g.size);
  if (broken.length) warnings.push(`${broken.length} paired trades had only some legs accepted. Live, the app stops the strategy at the first one, which here was at ${new Date(broken[0].time).toISOString().slice(0, 19)}Z.`);
  if (beyond) warnings.push(`${beyond} triggered orders were larger than the recorded depth. The rest was filled 1% worse than the last recorded level, which is a guess.`);
  if (to - from < 6 * 3_600_000) warnings.push(`This covers only ${to - from < 3_600_000 ? `${Math.round((to - from) / 60_000)} minutes` : `${((to - from) / 3_600_000).toFixed(1)} hours`} of market, which is too little to judge a strategy.`);
  if (accounts.length && count.filled + count.partlyFilled < 20) warnings.push(`Only ${count.filled + count.partlyFilled} orders filled. That is too few to tell skill from luck.`);
  const endUsd = startUsd === undefined ? 0 : total();
  const holdUsd = startUsd === undefined ? 0 : untouched() - startHold;
  const profitUsd = startUsd === undefined ? 0 : endUsd - startUsd;
  return {
    from, to, ticks, skippedPct: (skipped / ticks) * 100, delayMs,
    startUsd: startUsd ?? 0, endUsd, profitUsd, returnPct: startUsd ? (profitUsd / startUsd) * 100 : 0, holdUsd, maxDrawdownPct, feesUsd, fundingUsd,
    orders: { ...count, open: accounts.reduce((n, a) => n + a.orders.length, 0) }, rejections, takerUsd, makerUsd,
    slippageBps: takerUsd ? (slipCost / takerUsd) * 10_000 : 0,
    balances: Object.fromEntries(accounts.map((a) => [a.name, { ...a.cash, ...Object.fromEntries(Object.entries(a.positions).map(([s, p]) => [s, p.amount])) }])),
    metrics: Object.fromEntries(Object.entries(metrics).map(([k, m]) => [k, { min: m.min, avg: m.sum / m.n, max: m.max, last: m.last }])),
    log, equity, warnings,
  };
}

