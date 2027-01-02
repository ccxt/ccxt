import { getQuickJS, type QuickJSContext, type QuickJSRuntime } from 'quickjs-emscripten';

/**
 * AI-written strategy code runs in QuickJS compiled to WebAssembly. It has no network, files, timers or
 * access to this process: it receives data and returns the orders it wants, which then go through the risk gate.
 */
const PRELUDE = `(() => {
const sma = (a, n) => { if (a.length < n) return null; let s = 0; for (let i = a.length - n; i < a.length; i++) s += a[i]; return s / n; };
const ema = (a, n) => { if (a.length < n) return null; const k = 2 / (n + 1); let e = 0; for (let i = 0; i < n; i++) e += a[i]; e /= n; for (let i = n; i < a.length; i++) e = a[i] * k + e * (1 - k); return e; };
const stdev = (a, n) => { const m = sma(a, n); if (m === null) return null; let s = 0; for (let i = a.length - n; i < a.length; i++) s += (a[i] - m) ** 2; return Math.sqrt(s / n); };
const highest = (a, n) => a.length < n ? null : Math.max(...a.slice(-n));
const lowest = (a, n) => a.length < n ? null : Math.min(...a.slice(-n));
const rsi = (a, n = 14) => { if (a.length <= n) return null; let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = a[i] - a[i - 1]; if (d > 0) g += d; else l -= d; } g /= n; l /= n; for (let i = n + 1; i < a.length; i++) { const d = a[i] - a[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); };
const atr = (c, n = 14) => { if (c.length <= n) return null; let s = 0; for (let i = c.length - n; i < c.length; i++) s += Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)); return s / n; };
const bollinger = (a, n = 20, k = 2) => { const m = sma(a, n); if (m === null) return null; const d = stdev(a, n) * k; return { middle: m, upper: m + d, lower: m - d }; };
const closes = (c) => c.map((x) => x.close);
const fillPrice = (levels, amount) => { let left = amount, cost = 0; for (const [p, s] of levels) { const t = Math.min(left, s); cost += t * p; left -= t; if (left <= 1e-12) return cost / amount; } return null; };
Object.assign(globalThis, { sma, ema, stdev, highest, lowest, rsi, atr, bollinger, closes, fillPrice });
})()`;

const DRIVER = `
;(() => {
  const tick = typeof onTick === 'function' ? onTick : undefined;
  const hook = typeof onEvent === 'function' ? onEvent : undefined;
  const parse = JSON.parse, text = JSON.stringify;
  let series = {}, state = {}, logs = [];
  const candle = (r) => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5] });
  const run = (ctx) => {
    logs = [];
    ctx.drawings = ctx.drawings || [];
    ctx.state = state;
    ctx.log = (...a) => { if (logs.length < 20) logs.push(a.map((x) => typeof x === 'string' ? x : text(x)).join(' ').slice(0, 300)); };
    const out = tick(ctx) || {};
    state = out.state !== undefined ? out.state : ctx.state;
    return text({ orders: out.orders || [], cancel: out.cancel || [], alerts: out.alerts || [], metrics: out.metrics || {}, log: logs, state });
  };
  globalThis.__host = Object.freeze({
    ok: (name) => !!(name === 'onEvent' ? hook : tick),
    event: (s) => {
      const ctx = parse(s);
      logs = [];
      ctx.state = state;
      ctx.log = (...a) => { if (logs.length < 20) logs.push(a.map((x) => typeof x === 'string' ? x : text(x)).join(' ').slice(0, 300)); };
      const out = hook(ctx) || {};
      if (typeof out.then === 'function') throw new Error('onEvent cannot be async');
      state = ctx.state;
      return text({ out, log: logs, state });
    },
    setState: (s) => { state = parse(s); },
    tick: (s) => { const ctx = parse(s); for (const k in ctx.data) if (Array.isArray(ctx.data[k])) ctx.data[k] = ctx.data[k].map(candle); return run(ctx); },
    load: (s) => { const raw = parse(s); for (const k in raw) series[k] = { limit: raw[k].limit, rows: raw[k].rows.map(candle) }; },
    replay: (s) => {
      const ctx = parse(s);
      for (const k in ctx.upto) { const end = ctx.upto[k]; ctx.data[k] = series[k].rows.slice(Math.max(0, end - series[k].limit), end); }
      delete ctx.upto;
      return run(ctx);
    },
  });
})();
`;

export interface TickOutput {
  orders: any[];
  cancel: any[];
  alerts: any[];
  metrics: Record<string, number | string>;
  log: string[];
  state: unknown;
}

export class Sandbox {
  private deadline = 0;

  private constructor(private runtime: QuickJSRuntime, private vm: QuickJSContext, private budgetMs: number) {
    runtime.setMemoryLimit(96 * 1024 * 1024);
    runtime.setMaxStackSize(512 * 1024);
    runtime.setInterruptHandler(() => Date.now() > this.deadline);
  }

  static async create(code: string, budgetMs = 400, entry: 'onTick' | 'onEvent' = 'onTick') {
    const quick = await getQuickJS();
    const runtime = quick.newRuntime();
    const box = new Sandbox(runtime, runtime.newContext(), budgetMs);
    try {
      // Separate scripts, so strategy code can reuse a helper's name and error lines match its own source.
      box.eval(PRELUDE, 'helpers.js');
      box.eval(code, 'strategy.js');
      box.eval(DRIVER, 'driver.js');
      if (!box.call('ok', entry)) throw new Error(`The code must define function ${entry}(ctx) { ... }`);
      return box;
    } catch (e) {
      box.dispose();
      throw e;
    }
  }

  private unwrap(result: ReturnType<QuickJSContext['evalCode']>) {
    if (result.error) {
      const e = this.vm.dump(result.error);
      result.error.dispose();
      const late = Date.now() > this.deadline;
      const line = /strategy\.js:(\d+)/.exec(e?.stack ?? '');
      throw new Error(late ? `Ran longer than ${this.budgetMs} ms and was stopped` : `${e?.name ?? 'Error'}: ${e?.message ?? e}${line ? ` (line ${line[1]})` : ''}`);
    }
    const value = this.vm.dump(result.value);
    result.value.dispose();
    return value;
  }

  private eval(code: string, name: string) {
    this.deadline = Date.now() + 2000;
    return this.unwrap(this.vm.evalCode(code, name));
  }

  private call(method: string, arg?: string, budget = this.budgetMs) {
    this.deadline = Date.now() + budget;
    const { vm } = this;
    const host = vm.getProp(vm.global, '__host');
    const fn = vm.getProp(host, method);
    const args = arg === undefined ? [] : [vm.newString(arg)];
    const result = vm.callFunction(fn, host, ...args);
    for (const h of [host, fn, ...args]) h.dispose();
    return this.unwrap(result as any);
  }

  setState(state: unknown) {
    this.call('setState', JSON.stringify(state ?? {}));
  }

  tick(ctx: Record<string, unknown>): TickOutput {
    return JSON.parse(this.call('tick', JSON.stringify(ctx)));
  }

  /** For hooks: one call for one thing that happened. */
  event(ctx: Record<string, unknown>): { out: any; log: string[]; state: unknown } {
    return JSON.parse(this.call('event', JSON.stringify(ctx)));
  }

  /** Backtests load each series once and then only pass an index, which is what makes them fast. */
  load(series: Record<string, { limit: number; rows: number[][] }>) {
    this.call('load', JSON.stringify(series), 10_000);
  }

  replay(ctx: Record<string, unknown>): TickOutput {
    return JSON.parse(this.call('replay', JSON.stringify(ctx)));
  }

  dispose() {
    this.vm.dispose();
    this.runtime.dispose();
  }
}
