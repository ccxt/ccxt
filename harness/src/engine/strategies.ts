import crypto from 'node:crypto';
import type { BacktestResult, BacktestStats, InputSpec, OrderIntent, ReplayResult, StrategySpec, StrategyView, StressResult } from '../shared/types';
import { conditionsOf, isWaiting, readIntent } from '../shared/order';
import { exitWaits, fired, levelOf, waitsOf, type Wait } from './triggers';
import type { Candle, Markets } from './markets';
import { lossText } from './lossstop';
import type { Origin, Orders } from './orders';
import type { Recorder } from './recorder';
import { runReplay } from './replay';
import { Sandbox, type TickOutput } from './sandbox';
import { uid, type Store } from './store';
import { judge, neighbours, randomTiming, type Findings, type Trace } from './stress';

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
  /** The user wants strategies that were running to start again with the app. */
  resumes?(): boolean;
  stopped?(view: StrategyView): void;
  /** What is drawn on a market in this desk, with the prices its lines stand for now. */
  drawings?(deskId: string, exchange: string, symbol: string): unknown[];
}

const MAX_FAILURES = 5;
const MINUTE = 60_000;
const DAY = 86_400_000;

export interface ReplayOptions {
  /** Only the most recent hours of the development data. */
  hours?: number;
  final?: boolean;
  delayMs?: number;
  start?: Record<string, Record<string, number>>;
  /** Overrides for the strategy's params, for trying variants without saving. */
  params?: Record<string, unknown>;
  signal?: AbortSignal;
}

const intentsOf = (out: TickOutput, name: string): OrderIntent[] =>
  out.orders.slice(0, 10).map((o) => readIntent(o, name));

/** Runs strategies between AI turns. The model writes and adjusts them, but it is not in the tick loop. */
export class Strategies {
  readonly views = new Map<string, StrategyView>();
  readonly history = new Map<string, [number, Record<string, number>][]>();
  private running = new Map<string, Running>();
  /** Were running when the app closed, and wait to start again. */
  private interrupted = new Set<string>();
  private closed = false;

  constructor(private store: Store, private markets: Markets, private orders: Orders, private hooks: StrategyHooks, private recorder?: Recorder) {
    for (const file of store.list('strategies').filter((f) => f.endsWith('.json'))) {
      const spec = store.read<StrategyView | undefined>(`strategies/${file}`, undefined);
      if (!spec) continue;
      this.views.set(spec.id, spec);
      if (spec.status !== 'running') continue;
      // Nothing resumes by itself after a restart unless the user chose that: the market has moved.
      const resumes = Boolean(hooks.resumes?.());
      Object.assign(spec, { status: 'stopped', error: resumes ? 'The app was closed. Waiting for prices and accounts to start again' : 'Stopped because the app was closed' });
      if (resumes) this.interrupted.add(spec.id); // its file still says running, in case the app closes again before that
      else store.write(`strategies/${spec.id}.json`, spec);
    }
  }

  /** Starts what was running again, each once its accounts and prices answer. */
  async resume(patience = 5 * MINUTE, every = 5000) {
    if (!this.interrupted.size) return;
    // A strategy that takes the engine down would do so again and again.
    const times = this.store.read<number[]>('resumed.json', []).filter((t) => t > Date.now() - 30 * MINUTE);
    const looping = times.length >= 3;
    this.store.write('resumed.json', [...times, Date.now()]);
    const until = Date.now() + patience;
    const started: string[] = [];
    const failed: string[] = [];
    await Promise.all([...this.interrupted].map(async (id) => {
      let why = 'The app closed or stopped several times within half an hour';
      while (!looping) {
        try {
          const view = this.views.get(id);
          if (!view || !this.interrupted.has(id)) return; // stopped, started or removed in the meantime
          for (const a of view.accounts) {
            const { config, view: seen, error } = this.orders.find(a);
            if (!seen || error) throw new Error(`${config.name} does not answer${error ? `: ${error}` : ''}`);
          }
          await this.context(view);
          if (this.closed || !this.interrupted.has(id)) return;
          await this.start(id);
          started.push(view.name);
          return;
        } catch (e: any) {
          why = String(e.message).slice(0, 300);
        }
        if (Date.now() >= until) break;
        await new Promise((r) => setTimeout(r, every).unref());
        if (this.closed) return;
      }
      const view = this.views.get(id);
      if (!view || !this.interrupted.delete(id)) return;
      failed.push(`${view.name}: ${why}`);
      view.error = `Not started again after the app was closed. ${why}`;
      this.persist(view);
    }));
    if (this.closed) return;
    if (started.length) this.hooks.notice('info', 'Strategies started again', `The app was closed and is open again. Running: ${started.join(', ')}.`);
    if (failed.length) this.hooks.notice('critical', 'Not every strategy started again', failed.join('. '));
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
    const view: StrategyView = { ...spec, status: 'stopped', ticks: 0, metrics: onlyScalars(trial.metrics), log: trial.log.map((text) => ({ time: Date.now(), text })), orders: old?.orders ?? 0, replay: old?.replay, stress: old?.stress };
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
    return { now: Date.now(), params: spec.params, data, accounts, drawings: [...new Set(spec.inputs.map((i) => `${i.exchange}|${i.symbol}`))].flatMap((k) => this.hooks.drawings?.(spec.deskId, ...(k.split('|') as [string, string])) ?? []) };
  }

  async start(id: string) {
    const view = this.get(id);
    if (this.running.has(view.id)) return view;
    if (this.hooks.halted()) throw new Error('Trading is halted. Only the user can resume it.');
    for (const a of view.accounts) {
      const { name, limits } = this.orders.find(a).config;
      if (limits.lossCount?.hit) throw new Error(`${name}: ${lossText(limits.lossCount.hit)}`);
    }
    const box = await Sandbox.create(view.code);
    const saved = this.store.read<{ version?: number; state?: unknown }>(`strategies/${view.id}.state`, {});
    if (saved.version === view.version) box.setState(saved.state);
    const entry: Running = { box, busy: false, failures: 0, timer: setInterval(() => void this.tick(view.id), view.everySeconds * 1000) };
    this.running.set(view.id, entry);
    this.interrupted.delete(view.id);
    Object.assign(view, { status: 'running', error: undefined, startedAt: Date.now() });
    this.persist(view);
    void this.tick(view.id);
    return view;
  }

  stop(id: string, why?: string, failed = false) {
    const view = this.get(id);
    const entry = this.running.get(view.id);
    const ran = Boolean(entry);
    this.interrupted.delete(view.id);
    if (entry) {
      clearInterval(entry.timer);
      this.running.delete(view.id);
      // A tick in progress still needs the sandbox. It disposes of it when it finds itself stopped.
      if (!entry.busy) entry.box.dispose();
    }
    Object.assign(view, { status: failed ? 'error' : 'stopped', error: why });
    this.persist(view);
    if (ran) this.hooks.stopped?.(view);
    return view;
  }

  stopAll(why: string) {
    for (const id of [...this.running.keys(), ...this.interrupted]) this.stop(id, why);
  }

  stopUsing(account: string, why: string) {
    for (const id of [...this.running.keys(), ...this.interrupted]) if (this.get(id).accounts.includes(account)) this.stop(id, why);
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

  /** Everything a backtest needs, except the candles. */
  private async prepare(view: StrategyView, slippageBps = 2) {
    const driver = view.inputs.find((i) => i.kind === 'candles') ?? { ...view.inputs[0], kind: 'candles' as const, timeframe: '1m' };
    const timeframe = driver.timeframe ?? '1m';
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
    const input: Omit<BacktestInput, 'series'> = {
      code: view.code, inputs: view.inputs, driver: driver.id, params: view.params, timeframe,
      stepMs: (tf: string) => ex.parseTimeframe(tf) * 1000, fees, sizes, slippageBps,
      accounts: accounts.map((a) => ({ name: a.name, exchange: a.exchange })),
    };
    const candles = async (from: number, to: number) => {
      const series = new Map<string, Candle[]>();
      await Promise.all(view.inputs.filter((i) => i.kind !== 'funding').map(async (i) => {
        series.set(i.id, await this.markets.history(i.exchange, i.symbol, i.kind === 'candles' ? i.timeframe ?? '1m' : timeframe, from, to));
      }));
      return series;
    };
    return { input, candles, driver, step: input.stepMs(timeframe) };
  }

  /** Counts the different versions tested on a market. The best of many looks good even when none is. */
  private countTry(view: StrategyView, symbol: string) {
    const all = this.store.read<Record<string, Record<string, number>>>('tests.json', {});
    const mine = (all[`${view.deskId}|${symbol}`] ??= {});
    mine[crypto.createHash('sha1').update(JSON.stringify([view.code, view.params, view.inputs])).digest('hex').slice(0, 12)] = Date.now();
    this.store.write('tests.json', all);
    return Object.keys(mine).length;
  }

  async backtest(id: string, days: number, options: { slippageBps?: number } = {}): Promise<BacktestResult> {
    const view = this.get(id);
    const { version } = view;
    const { input, candles, driver } = await this.prepare(view, options.slippageBps);
    const to = Date.now();
    const { parts, ...result } = await runBacktest({ ...input, series: await candles(to - days * DAY, to) });
    const tries = this.countTry(view, driver.symbol);
    if (tries >= 10) result.warnings.push(`This is version number ${tries} tested on ${driver.symbol}. With that many, a good result can be luck. strategy_stress takes the count into account.`);
    view.backtest = { ...result, version, tries };
    this.persist(view);
    return view.backtest;
  }

  /** Runs the backtest again in ways that a lucky result does not survive. */
  async stress(id: string, options: { days?: number; signal?: AbortSignal } = {}): Promise<StressResult> {
    const view = this.get(id);
    const { version } = view;
    if (!view.inputs.some((i) => i.kind === 'candles')) throw new Error('This strategy reads no candles, so past prices cannot test it. For order books, use the final test on recorded data.');
    if (!view.accounts.length) throw new Error('This strategy places no orders, so there is no result to test.');
    const { input, candles, driver, step } = await this.prepare(view);
    const { signal } = options;
    const to = Date.now();
    const wanted = options.days ?? (view.backtest ? (view.backtest.to - view.backtest.from) / DAY : (3000 * step) / DAY);
    const span = Math.min(wanted * DAY, 20_000 * step);
    const series = await candles(to - span, to);
    const trace: Trace = { held: new Map(), moves: new Map() };
    const began = Date.now();
    const base = await runBacktest({ ...input, series, trace, signal });
    const each = Date.now() - began;
    const tries = this.countTry(view, driver.symbol);
    const notes: string[] = [];
    const found: Findings = { base: base.full, parts: base.parts, tries, market: driver.symbol, nearby: [], skipped: [], timing: base.full.trades ? randomTiming(trace) : undefined };
    if (base.full.returnPct > 0) {
      const more = 3 * input.slippageBps + 4;
      const fees = new Map([...input.fees].map(([k, v]) => [k, v * 1.5]));
      found.costs = { result: (await runBacktest({ ...input, fees, slippageBps: more, series, signal })).full, text: `fees half as high again and ${more / 100}% slippage` };
      const before = await candles(to - 2 * span, to - span).catch(() => undefined);
      if (before && (before.get(driver.id)?.length ?? 0) > 0.7 * (series.get(driver.id)!.length)) found.earlier = (await runBacktest({ ...input, series: before, signal })).full;
      else notes.push('The exchange has no complete history for the time before this period, so that check is missing.');
      const variants = neighbours(view.params);
      const room = Math.max(2, Math.floor(60_000 / Math.max(each, 1)));
      for (const v of variants.slice(0, room)) {
        try {
          found.nearby.push({ name: v.name, value: v.value, returnPct: (await runBacktest({ ...input, params: v.params, series, signal })).full.returnPct });
        } catch (e: any) {
          if (signal?.aborted) throw e;
          notes.push(`${v.name} ${v.value} could not be tested: ${e.message}`);
        }
      }
      if (variants.length > room) notes.push(`Only ${room} of ${variants.length} nearby settings were tested, because each run takes ${Math.round(each / 1000)} s.`);
      if (!variants.length) notes.push('The strategy has no numbers in its settings, so nearby settings could not be tried.');
    }
    notes.push(...base.warnings);
    const result: StressResult = { version, time: Date.now(), from: base.from, to: base.to, tries, notes, ...judge(found) };
    if (this.views.get(view.id) === view) {
      view.stress = result;
      this.persist(view);
    }
    return result;
  }

  /**
   * Backtest on recorded order books. The newest 30% of the data is held back: ordinary runs stop before it, and a
   * final test runs on it once. After that it counts as seen, and only what is recorded later is held back.
   */
  async replay(id: string, options: ReplayOptions = {}): Promise<ReplayResult> {
    const recorder = this.recorder!;
    const view = this.get(id);
    const { version } = view;
    const accounts = view.accounts.map((a) => this.orders.find(a).config);
    const traded = new Set(accounts.map((a) => a.exchange));
    const keys = [...new Set(view.inputs.filter((i) => i.kind !== 'candles' || traded.has(i.exchange) || recorder.has(i.exchange, i.symbol)).map((i) => `${i.exchange}|${i.symbol}`))];
    if (!keys.length) throw new Error('This strategy reads no recorded market. Use strategy_backtest for candle strategies.');
    const split = (key: string) => key.split('|') as [string, string];
    const spans = await Promise.all(keys.map(async (key) => {
      const [exchange, symbol] = split(key);
      const span = await recorder.span(exchange, symbol);
      if (!span) throw new Error(`${symbol} on ${exchange} has no recording yet. Start one with recording_start.`);
      return span;
    }));
    const start = Math.max(...spans.map((s) => s.from));
    const end = Math.min(...spans.map((s) => s.to));
    if (end - start < 10 * MINUTE) throw new Error(`These markets were recorded together for only ${Math.max(0, Math.round((end - start) / MINUTE))} minutes. At least 10 are needed, and hours or days say far more.`);
    const { heldBack, tries } = recorder.state;
    const locks = keys.map((k) => Math.max(heldBack[k] ?? 0, start + 0.7 * (end - start)));
    let [from, to] = [start, Math.min(...locks)];
    if (options.final) {
      [from, to] = [Math.max(...locks), end];
      if (to - from < 5 * MINUTE) throw new Error(`Only ${Math.max(0, Math.round((to - from) / MINUTE))} minutes are held back that no backtest has seen. Keep recording and run the final test later.`);
    } else if (options.hours) from = Math.max(from, to - options.hours * 60 * MINUTE);
    // Counted before running, so a run that is stopped halfway still counts as a look at the data.
    const attempt = Math.max(...keys.map((k) => tries[k] ?? 0)) + (options.final ? 0 : 1);
    keys.forEach((k, i) => {
      heldBack[k] = options.final ? Math.max(end, heldBack[k] ?? 0) : locks[i];
      tries[k] = options.final ? 0 : attempt;
    });
    recorder.save();
    const candles = new Map<string, { rows: Candle[]; step: number }>();
    await Promise.all(view.inputs.filter((i) => i.kind === 'candles').map(async (i) => {
      const timeframe = i.timeframe ?? '1m';
      const step = (await this.markets.exchange(i.exchange)).parseTimeframe(timeframe) * 1000;
      candles.set(i.id, { step, rows: await this.markets.history(i.exchange, i.symbol, timeframe, from - (i.limit ?? 200) * step, to) });
    }));
    const outcome = await runReplay({
      code: view.code, params: { ...view.params, ...options.params }, inputs: view.inputs, everySeconds: view.everySeconds, candles, from, to, signal: options.signal,
      readers: new Map(keys.map((k) => [k, recorder.reader(...split(k), from, to)])),
      delayMs: Math.max(50, options.delayMs ?? 250),
      accounts: accounts.map((a) => ({ name: a.name, exchange: a.exchange, maxOrderUsd: a.limits.maxOrderUsd, start: options.start?.[a.name] })),
    });
    const result: ReplayResult = { ...outcome, version, final: Boolean(options.final), tries: attempt, heldBackFrom: options.final ? end : Math.min(...locks), markets: keys };
    if (!result.final && attempt >= 10) result.warnings.push(`This is backtest number ${attempt} on this data. With that many tries, a good result can be luck. Only a final test on held-back data can tell.`);
    if (!options.params && this.views.get(view.id) === view) {
      view.replay = result;
      this.persist(view);
    }
    return result;
  }

  close() {
    this.closed = true;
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
  /** Filled with what was held during each candle, for the stress test. */
  trace?: Trace;
  signal?: AbortSignal;
}

/**
 * Replays the same onTick the live runner uses. It sees only candles that have closed, and its orders fill at the
 * next candle's open plus slippage and fees, never at the price that triggered them.
 */
export async function runBacktest(input: BacktestInput): Promise<Omit<BacktestResult, 'version' | 'tries'> & { parts: number[] }> {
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
    let breath = Date.now();
    for (let i = 0; i < driver.length; i++) {
      // Everything else in the app waits while this runs, so it lets go often.
      if (Date.now() - breath > 30) {
        await new Promise((r) => setImmediate(r));
        input.signal?.throwIfAborted();
        breath = Date.now();
      }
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
      const was = input.trace && new Map(priceNow);
      const worthBefore = equity.at(-1)?.[1] ?? start * books.length;
      for (const [key, s] of bySymbol) {
        const n = closedBy(`p|${key}`, s.rows, s.step, now);
        if (n) priceNow.set(key, s.rows[n - 1][4]);
        if (!input.trace) continue;
        // What is held from this candle's open, before a stop or target inside it.
        const [exchange, symbol] = key.split('|') as [string, string];
        const from = was!.get(key);
        const amount = books.reduce((t, b) => t + (b.exchange === exchange ? b.held[symbol]?.amount ?? 0 : 0), 0);
        const list = (m: Map<string, number[]>) => m.get(key) ?? (m.set(key, []), m.get(key)!);
        list(input.trace.held).push(from && worthBefore > 0 ? (amount * from * (symbol.includes(':') ? sizeOf(exchange, symbol) : 1)) / worthBefore : 0);
        list(input.trace.moves).push(from ? priceNow.get(key)! / from - 1 : 0);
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
    parts: [0, 1, 2, 3].map((q) => (equity[Math.max(Math.floor(((q + 1) * equity.length) / 4) - 1, 0)][1] / equity[Math.max(Math.floor((q * equity.length) / 4) - 1, 0)][1] - 1) * 100),
  };
}
