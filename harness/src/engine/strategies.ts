import type { BacktestResult, BacktestStats, InputSpec, OrderIntent, StrategySpec, StrategyView } from '../shared/types';
import { isWaiting, readIntent } from '../shared/order';
import { exitWaits, fired, levelOf, waitsOf, type Wait } from './triggers';
import type { Candle, Markets } from './markets';
import type { Origin, Orders } from './orders';
import { Sandbox, type TickOutput } from './sandbox';
import { uid, type Store } from './store';

interface Running {
  box: Sandbox;
  timer: NodeJS.Timeout;
  busy: boolean;
  failures: number;
}

export interface StrategyHooks {
  notice(level: 'info' | 'warn' | 'critical', title: string, text: string, deskId?: string): void;
  wake(deskId: string, text: string): void;
  changed(): void;
  metrics(id: string, time: number, metrics: Record<string, number>): void;
  halted(): boolean;
}

/** What an open order waits for, so a strategy can tell its stop from its entry. */
const conditionsOf = (o: OrderIntent) => Object.fromEntries((['triggerPrice', 'stopLossPrice', 'takeProfitPrice', 'trailingPercent', 'trailingAmount', 'reduceOnly'] as const).filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

const MAX_FAILURES = 5;

const intentsOf = (out: TickOutput, name: string): OrderIntent[] =>
  out.orders.slice(0, 10).map((o) => readIntent(o, name));

/** Runs strategies between AI turns. The model writes and adjusts them, but it is not in the tick loop. */
export class Strategies {
  readonly views = new Map<string, StrategyView>();
  readonly history = new Map<string, [number, Record<string, number>][]>();
  private running = new Map<string, Running>();

  constructor(private store: Store, private markets: Markets, private orders: Orders, private hooks: StrategyHooks) {
    for (const file of store.list('strategies').filter((f) => f.endsWith('.json'))) {
      const spec = store.read<StrategyView | undefined>(`strategies/${file}`, undefined);
      // Nothing resumes by itself after a restart: the market has moved and the user should choose.
      if (spec) this.views.set(spec.id, { ...spec, status: spec.status === 'running' ? 'stopped' : spec.status, error: spec.status === 'running' ? 'Stopped because the app was closed' : spec.error });
    }
  }

  private persist(view: StrategyView) {
    this.store.write(`strategies/${view.id}.json`, view);
    this.hooks.changed();
  }

  get(id: string) {
    const view = this.views.get(id) ?? [...this.views.values()].find((v) => v.name.toLowerCase() === id.toLowerCase());
    if (!view) throw new Error(`No strategy "${id}"`);
    return view;
  }

  /** Compile and try one tick before saving, so the author hears about mistakes straight away. */
  async save(input: Omit<StrategySpec, 'id' | 'version'> & { id?: string }): Promise<StrategyView> {
    const old = input.id ? this.get(input.id) : undefined;
    const accounts = input.accounts.map((a) => this.orders.find(a).config.id);
    const spec: StrategySpec = { ...input, accounts, id: old?.id ?? uid('strat'), version: (old?.version ?? 0) + 1, everySeconds: Math.max(1, input.everySeconds) };
    const seen = new Set<string>();
    for (const i of spec.inputs) {
      if (seen.has(i.id)) throw new Error(`Two inputs are called "${i.id}"`);
      seen.add(i.id);
      await this.markets.market(i.exchange, i.symbol);
    }
    const box = await Sandbox.create(spec.code);
    let trial: TickOutput;
    try {
      trial = box.tick(await this.context(spec, false));
    } finally {
      box.dispose();
    }
    if (old && this.running.has(old.id)) this.stop(old.id, 'Stopped because its code changed');
    const view: StrategyView = { ...spec, status: 'stopped', ticks: 0, metrics: onlyScalars(trial.metrics), log: trial.log.map((text) => ({ time: Date.now(), text })), orders: old?.orders ?? 0 };
    this.views.set(view.id, view);
    this.persist({ ...view, log: [] }); // the trial run's log is for the author, not for the running record
    this.views.set(view.id, { ...view, log: [] });
    return view;
  }

  private async context(spec: StrategySpec, checkAge = true) {
    const data: Record<string, unknown> = {};
    await Promise.all(spec.inputs.map(async (i) => {
      data[i.id] = await this.markets.read({ ...i, limit: i.limit ?? 200 });
      if (checkAge && i.kind !== 'candles' && this.markets.age(i) > 60_000) throw new Error(`${i.id} (${i.symbol} on ${i.exchange}) has not updated for ${Math.round(this.markets.age(i) / 1000)} s`);
    }));
    const accounts: Record<string, unknown> = {};
    for (const id of spec.accounts) {
      const { config, view } = this.orders.find(id);
      accounts[config.name] = view
        ? {
            exchange: config.exchange,
            equityUsd: view.equityUsd,
            balances: Object.fromEntries(view.balances.map((b) => [b.asset, { free: b.free, total: b.total }])),
            positions: Object.fromEntries(view.positions.map((p) => [p.symbol, { amount: p.amount, entry: p.entry, mark: p.mark, leverage: p.leverage }])),
            openOrders: view.openOrders.map((o) => ({ id: o.id, symbol: o.symbol, side: o.side, type: o.type, amount: o.amount, price: o.price, filled: o.filled, ...conditionsOf(o) })),
          }
        : { exchange: config.exchange, equityUsd: 0, balances: {}, positions: {}, openOrders: [] };
    }
    return { now: Date.now(), params: spec.params, data, accounts };
  }

  async start(id: string) {
    const view = this.get(id);
    if (this.running.has(view.id)) return view;
    if (this.hooks.halted()) throw new Error('Trading is halted. Only the user can resume it.');
    const box = await Sandbox.create(view.code);
    const saved = this.store.read<{ version?: number; state?: unknown }>(`strategies/${view.id}.state`, {});
    if (saved.version === view.version) box.setState(saved.state);
    const entry: Running = { box, busy: false, failures: 0, timer: setInterval(() => void this.tick(view.id), view.everySeconds * 1000) };
    this.running.set(view.id, entry);
    Object.assign(view, { status: 'running', error: undefined, startedAt: Date.now() });
    this.persist(view);
    void this.tick(view.id);
    return view;
  }

  stop(id: string, why?: string, failed = false) {
    const view = this.get(id);
    const entry = this.running.get(view.id);
    if (entry) {
      clearInterval(entry.timer);
      this.running.delete(view.id);
      // A tick in progress still needs the sandbox. It disposes of it when it finds itself stopped.
      if (!entry.busy) entry.box.dispose();
    }
    Object.assign(view, { status: failed ? 'error' : 'stopped', error: why });
    this.persist(view);
    return view;
  }

  stopAll(why: string) {
    for (const id of [...this.running.keys()]) this.stop(id, why);
  }

  async remove(id: string) {
    const view = this.get(id);
    this.stop(view.id);
    this.views.delete(view.id);
    this.store.remove(`strategies/${view.id}.json`);
    this.store.remove(`strategies/${view.id}.state`);
    this.hooks.changed();
  }

  private async tick(id: string) {
    const entry = this.running.get(id);
    const view = this.views.get(id);
    if (!entry || !view || entry.busy) return; // a slow tick is skipped, never stacked
    entry.busy = true;
    const alive = () => this.running.get(id) === entry;
    const say = (text: string) => (view.log = [...view.log, { time: Date.now(), text }].slice(-200));
    try {
      const ctx = await this.context(view);
      if (!alive()) return;
      const out = entry.box.tick(ctx);
      view.ticks++;
      view.lastTick = Date.now();
      view.metrics = onlyScalars(out.metrics);
      out.log.forEach(say);
      const numbers = Object.fromEntries(Object.entries(view.metrics).filter(([, v]) => typeof v === 'number')) as Record<string, number>;
      if (Object.keys(numbers).length) {
        const rows = this.history.get(id) ?? [];
        rows.push([view.lastTick, numbers]);
        this.history.set(id, rows.slice(-5000));
        this.hooks.metrics(id, view.lastTick, numbers);
      }
      this.store.write(`strategies/${id}.state`, { version: view.version, state: out.state });
      const origin: Origin = { kind: 'strategy', label: view.name, deskId: view.deskId };
      for (const c of out.cancel.slice(0, 20)) await this.orders.cancel(String(c)).catch((e) => say(`Cancel failed: ${e.message}`));
      const intents = intentsOf(out, view.name);
      const allowed = new Set(view.accounts);
      const stray = intents.find((i) => !allowed.has(this.orders.find(i.account).config.id));
      if (stray) throw new Error(`Order for ${stray.account}, which is not one of this strategy's accounts`);
      if (intents.length) {
        try {
          const results = await this.orders.submit(intents, origin);
          view.orders += results.filter((r) => r.status !== 'rejected').length;
          for (const r of results) say(`${r.side} ${Number(r.amount.toPrecision(6))} ${r.symbol}: ${r.status}${r.average ? ` at ${r.average.toPrecision(7)}` : ''}${r.error ? ` (${r.error})` : ''}`);
          const bad = results.filter((r) => r.status === 'rejected');
          if (bad.length && bad.length < results.length && alive()) {
            this.stop(id, 'Stopped: only part of a paired trade went through', true);
            this.hooks.wake(view.deskId, `Strategy "${view.name}" was stopped because only some legs of a paired trade went through. Check the resulting position and tell the user what happened and what you suggest.`);
          }
        } catch (e: any) {
          say(`Order refused: ${e.message}`); // a limit said no; the strategy itself is healthy
        }
      }
      for (const a of out.alerts.slice(0, 5)) {
        const text = String(a.text ?? a).slice(0, 500);
        this.hooks.notice(a.level === 'critical' || a.level === 'warn' ? a.level : 'info', view.name, text, view.deskId);
        if (a.wake) this.hooks.wake(view.deskId, `Strategy "${view.name}" asked for you: ${text}`);
      }
      entry.failures = 0;
      view.error = undefined;
    } catch (e: any) {
      if (!alive()) return;
      entry.failures++;
      view.error = String(e.message).slice(0, 400);
      say(`Error: ${view.error}`);
      if (entry.failures >= MAX_FAILURES) {
        this.stop(id, view.error, true);
        this.hooks.notice('critical', `${view.name} stopped`, `It failed ${MAX_FAILURES} times in a row: ${view.error}`, view.deskId);
        this.hooks.wake(view.deskId, `Strategy "${view.name}" (id ${id}) stopped after ${MAX_FAILURES} errors in a row: ${view.error}. Find the cause, fix it if it is in the code, and tell the user.`);
      }
    } finally {
      entry.busy = false;
      if (!alive()) entry.box.dispose();
      this.hooks.changed();
    }
  }

  async backtest(id: string, days: number, options: { slippageBps?: number } = {}): Promise<BacktestResult> {
    const view = this.get(id);
    const candles = view.inputs.filter((i) => i.kind === 'candles');
    const driver = candles[0] ?? { ...view.inputs[0], kind: 'candles' as const, timeframe: '1m' };
    const series = new Map<string, Candle[]>();
    const to = Date.now();
    const from = to - days * 86_400_000;
    const timeframe = driver.timeframe ?? '1m';
    await Promise.all(view.inputs.filter((i) => i.kind !== 'funding').map(async (i) => {
      const tf = i.kind === 'candles' ? i.timeframe ?? '1m' : timeframe;
      series.set(i.id, await this.markets.history(i.exchange, i.symbol, tf, from, to));
    }));
    const ex = await this.markets.exchange(driver.exchange);
    const accounts = view.accounts.map((a) => this.orders.find(a).config);
    const fees = new Map<string, number>();
    const sizes = new Map<string, number>();
    for (const i of view.inputs) {
      const m = await this.markets.market(i.exchange, i.symbol);
      if (accounts.length && (m.option || m.inverse)) throw new Error(`${i.symbol} cannot be backtested, because ${m.option ? 'options expire between candles' : 'its profit is paid in the coin itself'}. Paper trading simulates it on live prices.`);
      fees.set(`${i.exchange}|${i.symbol}`, m.taker ?? 0.001);
      sizes.set(`${i.exchange}|${i.symbol}`, m.contractSize ?? 1);
    }
    const result = await runBacktest({
      code: view.code, inputs: view.inputs, driver: driver.id, series, params: view.params, timeframe,
      stepMs: (tf: string) => ex.parseTimeframe(tf) * 1000, fees, sizes, slippageBps: options.slippageBps ?? 2,
      accounts: accounts.map((a) => ({ name: a.name, exchange: a.exchange })),
    });
    view.backtest = { ...result, version: view.version };
    this.persist(view);
    return view.backtest;
  }

  close() {
    for (const [id, entry] of this.running) {
      clearInterval(entry.timer);
      const view = this.views.get(id)!;
      this.store.write(`strategies/${id}.json`, view);
    }
    this.running.clear();
  }
}

const onlyScalars = (m: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(m ?? {}).slice(0, 24).filter(([, v]) => (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'string').map(([k, v]) => [k.slice(0, 40), typeof v === 'string' ? v.slice(0, 80) : v])) as Record<string, number | string>;

type Resting = OrderIntent & { id: string; filled: number; waits?: Wait[] };

interface BacktestInput {
  code: string;
  inputs: InputSpec[];
  driver: string;
  series: Map<string, Candle[]>;
  params: Record<string, unknown>;
  timeframe: string;
  stepMs(timeframe: string): number;
  fees: Map<string, number>;
  /** Coins in one contract, where that is not 1. */
  sizes?: Map<string, number>;
  slippageBps: number;
  accounts: { name: string; exchange: string }[];
  cash?: number;
}

/**
 * Replays the same onTick the live runner uses. It sees only candles that have closed, and its orders fill at the
 * next candle's open plus slippage and fees, never at the price that triggered them.
 */
export async function runBacktest(input: BacktestInput): Promise<Omit<BacktestResult, 'version'>> {
  const { series, inputs } = input;
  const driver = series.get(input.driver)!;
  const step = input.stepMs(input.timeframe);
  if (!driver || driver.length < 30) throw new Error(`Only ${driver?.length ?? 0} closed candles came back for this period. Use a shorter timeframe or more days.`);
  const warnings: string[] = [];
  const candleInputs = inputs.filter((i) => i.kind === 'candles');
  const quotes = inputs.filter((i) => i.kind === 'ticker' || i.kind === 'book');
  if (quotes.length) warnings.push('Order books and tickers were rebuilt from candle closes with a guessed spread, so spreads and arbitrage results here mean little. Paper trading is the real test for those.');
  if (inputs.some((i) => i.kind === 'funding')) warnings.push('Funding rates are not replayed and read as zero.');
  if (driver.length * step < 0.8 * (Date.now() - driver[0][0])) warnings.push('The exchange returned gaps in this history.');
  const bySymbol = new Map<string, { rows: Candle[]; step: number }>();
  for (const i of inputs) if (series.has(i.id)) bySymbol.set(`${i.exchange}|${i.symbol}`, { rows: series.get(i.id)!, step: input.stepMs(i.kind === 'candles' ? i.timeframe ?? '1m' : input.timeframe) });
  const start = input.cash ?? 10_000;
  const books = input.accounts.map((a) => ({ ...a, cash: start, held: {} as Record<string, { amount: number; entry: number }>, open: [] as Resting[] }));
  const sizeOf = (exchange: string, symbol: string) => input.sizes?.get(`${exchange}|${symbol}`) ?? 1;
  const box = await Sandbox.create(input.code);
  const equity: [number, number][] = [];
  const closedPnl: { time: number; pnl: number }[] = [];
  const feeAt: { time: number; fee: number }[] = [];
  let orderId = 0;
  let queue: OrderIntent[] = [];
  const cursor = new Map<string, number>();
  /** Number of rows of a series closed at time t. */
  const closedBy = (key: string, rows: Candle[], width: number, t: number) => {
    let n = cursor.get(key) ?? 0;
    while (n < rows.length && rows[n][0] + width <= t) n++;
    cursor.set(key, n);
    return n;
  };
  const priceNow = new Map<string, number>();
  try {
    box.load(Object.fromEntries(candleInputs.map((i) => [i.id, { limit: i.limit ?? 200, rows: series.get(i.id)! }])));
    const fill = (book: (typeof books)[number], o: OrderIntent, price: number, time: number) => {
      const sign = o.side === 'buy' ? 1 : -1;
      const perp = o.symbol.includes(':');
      const h = (book.held[o.symbol] ??= { amount: 0, entry: 0 });
      let amount = o.amount;
      if (o.reduceOnly || (!perp && o.side === 'sell')) amount = Math.min(amount, sign < 0 ? Math.max(h.amount, 0) : Math.max(-h.amount, 0));
      if (!perp && o.side === 'buy') amount = Math.min(amount, book.cash / (price * 1.002));
      if (!(amount > 0)) return;
      const size = perp ? sizeOf(book.exchange, o.symbol) : 1;
      const fee = amount * price * size * (input.fees.get(`${book.exchange}|${o.symbol}`) ?? 0.001);
      const closing = h.amount !== 0 && Math.sign(h.amount) !== sign ? Math.min(Math.abs(h.amount), amount) : 0;
      const pnl = closing * (price - h.entry) * Math.sign(h.amount) * size;
      if (closing) closedPnl.push({ time, pnl: pnl - fee });
      const before = Math.abs(h.amount) - closing;
      const opening = amount - closing;
      if (opening > 0) h.entry = closing ? price : (before * h.entry + opening * price) / (before + opening);
      h.amount += sign * amount;
      book.cash += (perp ? pnl : -sign * amount * price) - fee;
      feeAt.push({ time, fee });
      if (Math.abs(h.amount) < 1e-12) delete book.held[o.symbol];
      const exits = exitWaits(o);
      if (exits) book.open.push({ account: o.account, symbol: o.symbol, side: exits.side, type: 'market', amount, stopLossPrice: o.stopLoss?.triggerPrice, takeProfitPrice: o.takeProfit?.triggerPrice, reduceOnly: true, id: `bt_${++orderId}`, filled: 0, waits: exits.waits });
    };
    /** A conditional order trades at its price, or at the open when the market jumped past it, plus slippage at market. */
    const trigger = (book: (typeof books)[number], o: Resting, row: Candle, time: number) => {
      const hit = fired(o.waits!, row[3], row[2]);
      if (!hit) return false;
      const level = levelOf(hit)!;
      const at = hit.above ? Math.max(level, row[1]) : Math.min(level, row[1]);
      if (hit.limit !== undefined && (o.side === 'buy' ? hit.limit < at : hit.limit > at)) {
        o.waits = undefined;
        o.type = 'limit';
        o.price = hit.limit;
        return false;
      }
      fill(book, o, at * (hit.limit !== undefined ? 1 : 1 + ((o.side === 'buy' ? 1 : -1) * input.slippageBps) / 10_000), time);
      return true;
    };
    for (let i = 0; i < driver.length; i++) {
      const bar = driver[i];
      const now = bar[0] + step;
      for (const o of queue) {
        const book = books.find((b) => b.name.toLowerCase() === o.account.toLowerCase());
        if (!book) throw new Error(`Order for unknown account "${o.account}"`);
        const s = bySymbol.get(`${book.exchange}|${o.symbol}`);
        if (!s) throw new Error(`Order for ${o.symbol} on ${book.exchange}, which is not one of the inputs`);
        const own = s.rows === driver ? bar : s.rows.find((r) => r[0] >= bar[0]);
        if (!own) continue;
        const slip = 1 + ((o.side === 'buy' ? 1 : -1) * input.slippageBps) / 10_000;
        if (isWaiting(o)) book.open.push({ ...o, id: `bt_${++orderId}`, filled: 0, waits: waitsOf(o, own[1]) });
        else if (o.type === 'market' || (o.side === 'buy' ? o.price! >= own[1] : o.price! <= own[1])) fill(book, o, own[1] * (o.type === 'market' ? slip : 1), own[0]);
        else if (!['IOC', 'FOK'].includes(o.timeInForce ?? '')) book.open.push({ ...o, id: `bt_${++orderId}`, filled: 0 });
      }
      queue = [];
      for (const [key, s] of bySymbol) {
        const n = closedBy(`p|${key}`, s.rows, s.step, now);
        if (n) priceNow.set(key, s.rows[n - 1][4]);
      }
      for (const book of books) {
        const pending = book.open;
        book.open = []; // exits that a fill below attaches are first tested on the next candle
        const left = pending.filter((o) => {
          const s = bySymbol.get(`${book.exchange}|${o.symbol}`)!;
          const row = s.rows === driver ? bar : s.rows[(cursor.get(`p|${book.exchange}|${o.symbol}`) ?? 1) - 1];
          if (o.expiresAt && now >= o.expiresAt) return false;
          const amount = book.held[o.symbol]?.amount ?? 0;
          if (o.reduceOnly && (o.side === 'sell' ? amount <= 0 : amount >= 0)) return false;
          if (!row) return true;
          if (o.waits) return !trigger(book, o, row, now);
          if (!(o.side === 'buy' ? row[3] < o.price! : row[2] > o.price!)) return true;
          fill(book, o, o.price!, now);
          return false;
        });
        book.open = [...left, ...book.open];
      }
      const worth = books.reduce((sum, b) => sum + b.cash + Object.entries(b.held).reduce((s, [symbol, h]) => {
        const p = priceNow.get(`${b.exchange}|${symbol}`) ?? h.entry;
        return s + h.amount * (symbol.includes(':') ? (p - h.entry) * sizeOf(b.exchange, symbol) : p);
      }, 0), 0);
      equity.push([now, worth]);
      const upto = Object.fromEntries(candleInputs.map((c) => [c.id, closedBy(c.id, series.get(c.id)!, input.stepMs(c.timeframe ?? '1m'), now)]));
      const data: Record<string, unknown> = {};
      for (const q of inputs.filter((x) => x.kind !== 'candles')) {
        const p = priceNow.get(`${q.exchange}|${q.symbol}`) ?? 0;
        if (q.kind === 'funding') data[q.id] = { rate: 0, hours: 8, annualPct: 0 };
        else if (q.kind === 'ticker') data[q.id] = { last: p, bid: p * 0.99995, ask: p * 1.00005, time: now };
        else data[q.id] = { bids: [[p * 0.99995, 1e9 / p]], asks: [[p * 1.00005, 1e9 / p]], time: now };
      }
      const accounts = Object.fromEntries(books.map((b) => [b.name, {
        exchange: b.exchange,
        equityUsd: b.cash + Object.entries(b.held).reduce((s, [sym, h]) => s + h.amount * ((priceNow.get(`${b.exchange}|${sym}`) ?? h.entry) - (sym.includes(':') ? h.entry : 0)) * (sym.includes(':') ? sizeOf(b.exchange, sym) : 1), 0),
        balances: { USDT: { free: b.cash, total: b.cash }, USDC: { free: b.cash, total: b.cash }, USD: { free: b.cash, total: b.cash }, ...Object.fromEntries(Object.entries(b.held).filter(([s]) => !s.includes(':')).map(([s, h]) => [s.split('/')[0], { free: h.amount, total: h.amount }])) },
        positions: Object.fromEntries(Object.entries(b.held).filter(([s]) => s.includes(':')).map(([s, h]) => [s, { amount: h.amount, entry: h.entry, mark: priceNow.get(`${b.exchange}|${s}`) }])),
        openOrders: b.open.map(({ waits, ...o }) => o),
      }]));
      const out = box.replay({ now, params: input.params, data, accounts, upto });
      for (const c of out.cancel) for (const b of books) b.open = b.open.filter((o) => o.id !== String(c));
      queue = intentsOf(out, 'backtest').filter((o) => o.amount > 0);
    }
  } finally {
    box.dispose();
  }
  if (books.length && !closedPnl.length) warnings.push('No position was closed in this period, so the win rate and profit factor say nothing yet.');
  const cut = Math.floor(equity.length * 0.7);
  const stats = (a: number, b: number): BacktestStats => {
    const part = equity.slice(a, b);
    const rets = part.slice(1).map((e, i) => e[1] / part[i][1] - 1);
    const mean = rets.reduce((s, r) => s + r, 0) / (rets.length || 1);
    const sd = Math.sqrt(rets.reduce((s, r) => s + (r - mean) ** 2, 0) / (rets.length || 1));
    let peak = -Infinity;
    let dd = 0;
    for (const [, v] of part) {
      peak = Math.max(peak, v);
      dd = Math.max(dd, 1 - v / peak);
    }
    const [t0, t1] = [part[0][0], part[part.length - 1][0]];
    const closed = closedPnl.filter((c) => c.time >= t0 && c.time <= t1);
    const wins = closed.filter((c) => c.pnl > 0).reduce((s, c) => s + c.pnl, 0);
    const losses = -closed.filter((c) => c.pnl <= 0).reduce((s, c) => s + c.pnl, 0);
    return {
      returnPct: (part[part.length - 1][1] / part[0][1] - 1) * 100,
      holdPct: (driver[b - 1][4] / driver[a][4] - 1) * 100,
      maxDrawdownPct: dd * 100,
      sharpe: sd ? (mean / sd) * Math.sqrt((365 * 86_400_000) / step) : 0,
      trades: closed.length,
      winRatePct: closed.length ? (closed.filter((c) => c.pnl > 0).length / closed.length) * 100 : 0,
      profitFactor: losses ? wins / losses : wins ? 999 : 0,
      feesUsd: feeAt.filter((f) => f.time >= t0 && f.time <= t1).reduce((s, f) => s + f.fee, 0),
    };
  };
  const every = Math.max(1, Math.floor(equity.length / 400));
  return {
    from: driver[0][0], to: driver[driver.length - 1][0] + step, bars: driver.length, timeframe: input.timeframe,
    full: stats(0, equity.length), outOfSample: stats(cut, equity.length), equity: equity.filter((_, i) => i % every === 0 || i === equity.length - 1), warnings,
  };
}
