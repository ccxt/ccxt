import fs from 'node:fs';
import type { AccountView, HookEvent, HookSpec, HookView, OrderIntent, OrderRecord, StrategyView } from '../shared/types';
import { conditionsOf, readIntent } from '../shared/order';
import { Sandbox } from './sandbox';
import { uid, type Store } from './store';

export const HOOK_EVENTS: Record<HookEvent, string> = {
  before_order: 'before an order that opens something is sent. Can only block it or ask you first',
  order_placed: 'an order was accepted by the exchange',
  order_filled: 'an order filled completely, also a stop or target attached to another order',
  order_canceled: 'an order was canceled, with what had filled until then',
  order_rejected: 'an order was refused by the exchange',
  position_opened: 'a derivatives position appeared',
  position_changed: 'its size changed',
  position_closed: 'it is gone',
  big_move: 'a large price move on something open',
  alert: 'an alert of the user or the AI fired',
  strategy_stopped: 'a strategy stopped or failed',
  app_started: 'the app has started and read the accounts',
  day_ended: 'a new day began, local time. Carries the figures of the day before',
  clock: 'every so many minutes',
};

export interface HookData { [key: string]: unknown }
export interface HookHost {
  accounts(): AccountView[];
  orders(): OrderRecord[];
  strategies(): StrategyView[];
  notice(level: 'info' | 'warn' | 'critical', title: string, text: string, deskId?: string): void;
  wake(deskId: string | undefined, text: string, outside: boolean): void;
  submit(intent: OrderIntent, hook: HookSpec): Promise<unknown>;
  mcp(server: string, tool: string, args: Record<string, unknown>): Promise<unknown>;
  changed(): void;
}

const BUDGET = 300;
const MAX_FAILURES = 5;
const PER_MINUTE = 120;
const FILE_LIMIT = 20e6;
const STOP_AFTER = 120_000;

interface Live { box: Sandbox; queue: Promise<void>; recent: number[]; notices: number[]; failures: number }

const cell = (v: unknown) => {
  // A spreadsheet would run text that starts like a formula.
  const s = typeof v === 'number' ? String(v) : String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const csv = (row: unknown[]) => row.map(cell).join(',');
const day = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const list = (v: unknown, most: number): any[] => (Array.isArray(v) ? v.slice(0, most) : v === undefined || v === null ? [] : [v]);

/** Can this order close or protect something? */
const protects = (o: OrderRecord) => Boolean(o.stopLossPrice || o.trailingPercent || o.trailingAmount || (o.triggerPrice && o.reduceOnly));

/**
 * Code that runs by itself when something happens. Some of it is part of the app. The rest the AI writes for the user,
 * and it runs in the same sealed sandbox as strategies: it gets data, and returns what it wants done.
 */
export class Hooks {
  readonly views = new Map<string, HookView>();
  private live = new Map<string, Live>();
  private timer = setInterval(() => this.tick(), 10_000);
  private stopChecks: Record<string, { due: number; done?: boolean }>;
  private today: { day: string; equity?: number; last?: number };

  constructor(private store: Store, private host: HookHost) {
    for (const f of store.list('hooks')) {
      const v = f.endsWith('.json') ? store.read<HookView | undefined>(`hooks/${f}`, undefined) : undefined;
      if (v) this.views.set(v.id, v);
    }
    this.stopChecks = store.read('hooks-stops.state', {});
    this.today = store.read('hooks-day.state', { day: day(Date.now()) });
  }

  // ---- Custom hooks ----

  private persist(v: HookView) {
    this.store.write(`hooks/${v.id}.json`, v);
    this.host.changed();
  }

  get(id: string) {
    const v = this.views.get(id) ?? [...this.views.values()].find((x) => x.name.toLowerCase() === id.toLowerCase());
    if (!v) throw new Error(`No hook "${id}"`);
    return v;
  }

  /** Checks a hook and runs it once for each of its events on an example, without doing what it asks for. */
  async tryOut(spec: HookSpec) {
    if (!spec.events.length) throw new Error('Name at least one event');
    if (spec.events.includes('clock') && !(spec.everyMinutes! >= 1)) throw new Error('A clock hook needs everyMinutes, 1 or more');
    const box = await Sandbox.create(spec.code, BUDGET, 'onEvent');
    try {
      return spec.events.map((event) => {
        const { out, log } = box.event(this.context(event, this.example(event)));
        return { event, wouldDo: this.read(spec, event, out).plain, log };
      });
    } finally {
      box.dispose();
    }
  }

  save(spec: HookSpec) {
    if (!this.views.has(spec.id) && this.views.size >= 30) throw new Error('30 hooks is the limit. Remove some first.');
    this.unload(spec.id);
    const old = this.views.get(spec.id);
    const v: HookView = { ...spec, on: true, runs: old?.runs ?? 0, log: [], version: (old?.version ?? 0) + 1 };
    this.views.set(v.id, v);
    this.store.remove(`hooks/${v.id}.state`);
    this.persist(v);
    return v;
  }

  turn(id: string, on: boolean) {
    const v = this.get(id);
    this.unload(v.id);
    Object.assign(v, { on, error: undefined });
    this.persist(v);
  }

  remove(id: string) {
    const v = this.get(id);
    this.unload(v.id);
    this.views.delete(v.id);
    this.store.remove(`hooks/${v.id}.json`);
    this.store.remove(`hooks/${v.id}.state`);
    this.host.changed();
    return v;
  }

  private unload(id: string) {
    const l = this.live.get(id);
    this.live.delete(id);
    if (l) void l.queue.finally(() => l.box.dispose());
  }

  private async load(v: HookView) {
    const have = this.live.get(v.id);
    if (have) return have;
    const box = await Sandbox.create(v.code, BUDGET, 'onEvent');
    const raced = this.live.get(v.id);
    if (raced || !v.on || this.views.get(v.id) !== v) {
      box.dispose();
      return raced;
    }
    box.setState(this.store.read(`hooks/${v.id}.state`, {}));
    const l: Live = { box, queue: Promise.resolve(), recent: [], notices: [], failures: 0 };
    this.live.set(v.id, l);
    return l;
  }

  private context(event: HookEvent, data: HookData) {
    const accounts = Object.fromEntries(this.host.accounts().map((a) => [a.name, {
      exchange: a.exchange, env: a.env, equityUsd: a.equityUsd, dayStartUsd: a.dayStartUsd, usedTodayUsd: a.usedTodayUsd,
      balances: Object.fromEntries(a.balances.map((b) => [b.asset, { free: b.free, total: b.total, usd: b.usd }])),
      positions: Object.fromEntries(a.positions.map((p) => [p.symbol, { amount: p.amount, entry: p.entry, mark: p.mark, unrealizedUsd: p.unrealizedUsd, leverage: p.leverage }])),
      openOrders: a.openOrders.map((o) => ({ id: o.id, symbol: o.symbol, side: o.side, type: o.type, amount: o.amount, price: o.price, filled: o.filled, ...conditionsOf(o) })),
    }]));
    const now = new Date();
    return { event, now: now.getTime(), hour: now.getHours(), weekday: now.getDay(), date: day(now.getTime()), accounts, recentOrders: this.host.orders().slice(-50).map((o) => this.plainOrder(o)), ...data };
  }

  private accountName(id: string) {
    return this.host.accounts().find((a) => a.id === id)?.name ?? id;
  }

  plainOrder(o: OrderRecord) {
    return { id: o.id, account: this.accountName(o.account), symbol: o.symbol, side: o.side, type: o.type, amount: o.amount, price: o.price, status: o.status, opens: o.reducing === undefined ? undefined : !o.reducing, filled: o.filled, average: o.average, valueUsd: o.valueUsd, feeUsd: o.feeUsd, by: o.origin, source: o.source, reason: o.reason, time: o.time, error: o.error, ...conditionsOf(o) };
  }

  private example(event: HookEvent): HookData {
    const account = this.host.accounts()[0]?.name ?? 'Example';
    const order = { id: 'example', account, symbol: 'BTC/USDT', side: 'buy', type: 'limit', amount: 0.001, price: 50_000, status: 'filled', opens: true, filled: 0.001, average: 50_000, valueUsd: 50, feeUsd: 0.05, by: 'agent', source: 'AI', reason: 'An example', time: Date.now() };
    if (event === 'before_order') return { order: { ...order, status: undefined, filled: undefined, average: undefined, feeUsd: undefined } };
    if (event.startsWith('order_')) return { order: { ...order, status: { order_placed: 'open', order_filled: 'filled', order_canceled: 'canceled', order_rejected: 'rejected' }[event as string] } };
    if (event.startsWith('position_')) return { position: { account, symbol: 'BTC/USDT:USDT', before: event === 'position_opened' ? 0 : 1, amount: event === 'position_closed' ? 0 : 2, entry: 50_000, price: 51_000 } };
    if (event === 'big_move') return { account, symbol: 'BTC/USDT', text: 'BTC/USDT moved -3.10%' };
    if (event === 'alert') return { name: 'BTC at 50000', text: 'BTC/USDT on okx is at 50000' };
    if (event === 'strategy_stopped') return { strategy: { id: 'example', name: 'Example', status: 'error', error: 'An example' } };
    if (event === 'day_ended') return { day: { date: day(Date.now()), startUsd: 1000, equityUsd: 1010, changeUsd: 10, orders: 3, feesUsd: 0.4 } };
    return {};
  }

  /** What a hook asked for, checked and cut to size. `plain` is for showing. */
  private read(spec: HookSpec, event: HookEvent, out: any) {
    const o = out && typeof out === 'object' ? out : {};
    const text = (v: unknown, most = 500) => String(v ?? '').slice(0, most);
    const before = event === 'before_order';
    const requests = list(o.requests, 3).map((r) => {
      const url = new URL(String(r.url));
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('Requests need an https address');
      if (!spec.hosts.includes(url.host)) throw new Error(`${url.host} is not in this hook's hosts`);
      return { url: url.href, host: url.host, body: r.body ?? {} };
    });
    const mcp = list(o.mcp, 3).map((m) => {
      if (!spec.mcp.includes(`${m.server}/${m.tool}`)) throw new Error(`${m.server}/${m.tool} is not in this hook's mcp list`);
      return { server: String(m.server), tool: String(m.tool), arguments: m.arguments ?? {} };
    });
    const orders = list(o.orders, 5).map((x) => readIntent(x, `Hook "${spec.name}"`));
    if (orders.length && !spec.closes) throw new Error('This hook returns orders, but was saved without closes: true');
    const files = list(o.files, 10).map((f) => {
      if (!/^[\w-]{1,60}\.(csv|txt|md|jsonl)$/.test(String(f.name))) throw new Error('A file name looks like fills.csv, and may end in csv, txt, md or jsonl');
      return { name: String(f.name), line: Array.isArray(f.row) ? csv(f.row.slice(0, 40)) : text(f.line ?? JSON.stringify(f.row), 4000).replace(/[\r\n]+/g, ' '), header: Array.isArray(f.header) ? csv(f.header.slice(0, 40)) : undefined };
    });
    const did = {
      block: o.block ? text(o.block === true ? 'no reason given' : o.block, 300) : undefined,
      ask: o.ask ? text(o.ask === true ? 'the hook wants you to look' : o.ask, 300) : undefined,
      notify: list(o.notify, 3).map((n) => ({ level: (['warn', 'critical'].includes(n?.level) ? n.level : 'info') as 'info' | 'warn' | 'critical', text: text(n?.text ?? n) })),
      wake: o.wake ? text(o.wake, 1500) : undefined,
      files, requests, mcp, orders,
    };
    if (before && (did.notify.length || did.wake || files.length || requests.length || mcp.length || orders.length)) throw new Error('before_order can only return block or ask. Do the rest on order_placed.');
    if (!before && (did.block || did.ask)) throw new Error('Only before_order can block or ask');
    const plain = Object.fromEntries(Object.entries(did).filter(([, v]) => (Array.isArray(v) ? v.length : v !== undefined)));
    return { ...did, plain };
  }

  private say(v: HookView, text: string) {
    v.log = [...v.log, { time: Date.now(), text: text.slice(0, 300) }].slice(-40);
  }

  /**
   * Runs before an order that opens something. Orders that close or protect never come here, so no hook can trap a position.
   * A hook that breaks refuses the order: a check that cannot run has not said yes.
   */
  async before(order: OrderIntent & { valueUsd: number; by: string; source: string }): Promise<{ block?: string; ask: string[] }> {
    const ask: string[] = [];
    for (const v of this.views.values()) {
      if (!v.on || !v.events.includes('before_order')) continue;
      let why: string | undefined;
      try {
        const l = await this.load(v);
        if (!l) continue;
        const saved = this.store.read(`hooks/${v.id}.state`, {});
        try {
          const { exchangeParams, ...rest } = order;
          const { out, log } = l.box.event(this.context('before_order', { order: { ...rest, account: this.accountName(order.account), special: exchangeParams } }));
          for (const t of log) this.say(v, t);
          const r = this.read(v, 'before_order', out);
          if (r.ask) ask.push(`Your hook "${v.name}": ${r.ask}`);
          why = r.block && `Your hook "${v.name}" blocked this order: ${r.block}`;
        } finally {
          l.box.setState(saved); // an order can be checked twice, and may still not be sent
        }
        v.error = undefined;
      } catch (e: any) {
        v.error = String(e.message).slice(0, 300);
        why = `Your hook "${v.name}" could not check this order, so it was not sent: ${v.error}. Fix the hook, or switch it off in Settings, Hooks.`;
      }
      v.runs++;
      v.last = Date.now();
      if (why) this.say(v, why);
      this.host.changed();
      if (why) return { block: why, ask };
    }
    return { ask };
  }

  /** Something happened. The built-in hooks see it first. `outside` marks text by strangers, such as news. */
  emit(event: Exclude<HookEvent, 'before_order'>, data: HookData, { outside = false, byHook = false, only = '' } = {}) {
    for (const v of this.views.values()) {
      if (!v.on || !v.events.includes(event) || (only && v.id !== only)) continue;
      if (byHook && v.closes) continue; // orders of hooks must not set off each other
      void this.run(v, event, data, outside);
    }
  }

  private async run(v: HookView, event: HookEvent, data: HookData, outside: boolean) {
    const l = await this.load(v).catch((e) => void this.failed(v, undefined, e));
    if (!l) return;
    l.queue = l.queue.then(async () => {
      if (this.live.get(v.id) !== l) return;
      const now = Date.now();
      l.recent = l.recent.filter((t) => t > now - 60_000);
      if (l.recent.length >= PER_MINUTE) return this.say(v, `Skipped ${event}: it already ran ${PER_MINUTE} times in a minute`);
      l.recent.push(now);
      v.runs++;
      v.last = now;
      try {
        const { out, log, state } = l.box.event(this.context(event, data));
        for (const t of log) this.say(v, t);
        this.store.write(`hooks/${v.id}.state`, state);
        const r = this.read(v, event, out);
        this.say(v, `${event}${Object.keys(r.plain).length ? `: ${Object.keys(r.plain).join(', ')}` : ', nothing to do'}`);
        await this.act(v, l, r, outside || Boolean(v.outside));
        l.failures = 0;
        v.error = undefined;
      } catch (e) {
        this.failed(v, l, e);
      }
      if (this.views.get(v.id) === v) this.persist(v);
    });
    await l.queue;
  }

  private async act(v: HookView, l: Live, r: ReturnType<Hooks['read']>, outside: boolean) {
    for (const f of r.files) this.write(f.name, f.line, f.header);
    l.notices = l.notices.filter((t) => t > Date.now() - 3_600_000);
    for (const n of r.notify) {
      if (l.notices.push(Date.now()) > 30) this.say(v, 'Message not sent: 30 an hour is the limit');
      else this.host.notice(n.level, v.name, n.text, v.deskId);
    }
    if (r.wake) this.host.wake(v.deskId, `Your hook "${v.name}" asked for you: ${r.wake}`, outside);
    // One that fails must not keep the others from running.
    const results = await Promise.allSettled([
      ...r.orders.map((o) => this.host.submit(o, v)),
      ...r.requests.map(async (q) => {
        const res = await fetch(q.url, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json' }, body: JSON.stringify(q.body).slice(0, 20_000), signal: AbortSignal.timeout(10_000) }).catch((e) => { throw new Error(`${q.host} could not be reached (${e.cause?.code ?? e.name})`); });
        if (!res.ok) throw new Error(`${q.host} answered ${res.status}`);
      }),
      ...r.mcp.map((m) => this.host.mcp(m.server, m.tool, m.arguments)),
    ]);
    const bad = results.filter((x) => x.status === 'rejected').map((x) => String((x as PromiseRejectedResult).reason?.message ?? x));
    if (bad.length) throw new Error(bad.join('; '));
  }

  private failed(v: HookView, l: Live | undefined, e: any) {
    v.error = String(e?.message ?? e).slice(0, 300);
    this.say(v, `Error: ${v.error}`);
    if (l && ++l.failures < MAX_FAILURES) return;
    // One that also checks orders stays on, because switching it off would let orders through.
    if (v.events.includes('before_order')) {
      if (l?.failures === MAX_FAILURES) this.host.notice('warn', `Hook "${v.name}" keeps failing`, v.error!, v.deskId);
      return;
    }
    const why = v.error;
    this.unload(v.id);
    v.on = false;
    this.persist(v);
    this.host.notice('warn', `Hook "${v.name}" was switched off`, `It failed ${l ? `${MAX_FAILURES} times in a row` : 'to start'}: ${why}`, v.deskId);
  }

  private write(name: string, line: string, header?: string) {
    const file = this.store.file(`logs/${name}`);
    const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
    if (size > FILE_LIMIT) throw new Error(`logs/${name} is full (${FILE_LIMIT / 1e6} MB). Move it away to start a new one.`);
    fs.appendFileSync(file, `${!size && header ? `${header}\n` : ''}${line}\n`, { mode: 0o600 });
  }

  // ---- Always on ----

  /** Called for every change of an order, whoever sent it. */
  order(event: 'order_placed' | 'order_filled' | 'order_canceled' | 'order_rejected', r: OrderRecord) {
    if (event === 'order_filled' || (event === 'order_canceled' && r.filled > 0)) {
      this.quietly('trades.csv', csv([new Date().toISOString(), this.accountName(r.account), r.symbol, r.side, r.type, r.filled, r.average ?? r.price ?? '', r.valueUsd ? Math.round((r.valueUsd * (r.amount ? r.filled / r.amount : 1)) * 100) / 100 : '', r.feeUsd, r.source, r.reason ?? '', r.id]), 'time,account,market,side,type,amount,price,value_usd,fee_usd,by,reason,order');
      if (r.side === 'buy' && !r.symbol.includes(':') && r.origin === 'agent') this.checkStop(`${r.account}|${r.symbol}`);
    }
    this.emit(event, { order: this.plainOrder(r) }, { byHook: r.source.startsWith('Hook: ') });
  }

  position(account: string, symbol: string, before: number, amount: number, entry?: number, price?: number) {
    const event = !amount ? 'position_closed' : !before || Math.sign(before) !== Math.sign(amount) ? 'position_opened' : 'position_changed';
    const key = `${account}|${symbol}`;
    if (event === 'position_opened') this.checkStop(key, true);
    if (event === 'position_closed') this.forgetStop(key);
    this.emit(event, { position: { account: this.accountName(account), symbol, before, amount, entry, price } });
  }

  private quietly(name: string, line: string, header: string) {
    try {
      this.write(name, line, header);
    } catch (e: any) {
      console.error(`logs/${name}: ${e.message}`);
    }
  }

  private checkStop(key: string, again = false) {
    if (this.stopChecks[key] && !again) return;
    this.stopChecks[key] = { due: Date.now() + STOP_AFTER };
    this.store.write('hooks-stops.state', this.stopChecks);
  }

  private forgetStop(key: string) {
    if (!this.stopChecks[key]) return;
    delete this.stopChecks[key];
    this.store.write('hooks-stops.state', this.stopChecks);
  }

  private missingStops(now: number) {
    for (const [key, c] of Object.entries(this.stopChecks)) {
      if (now < c.due) continue;
      const [id, symbol] = key.split('|');
      const a = this.host.accounts().find((x) => x.id === id);
      if (a?.error) continue; // look again when it answers
      const p = a?.positions.find((x) => x.symbol === symbol);
      const coin = !symbol.includes(':') && a?.balances.find((b) => b.asset === symbol.split('/')[0] && b.usd >= 5);
      if (!a || (!p && !coin)) {
        this.forgetStop(key);
        continue;
      }
      if (c.done) continue;
      c.done = true;
      this.store.write('hooks-stops.state', this.stopChecks);
      const last = this.host.orders().findLast((r) => r.account === id && r.symbol === symbol && r.filled > 0 && !protects(r));
      // Some exchanges do not list a stop that came attached to the entry. Options and predictions have none.
      const covered = a.openOrders.some((o) => o.symbol === symbol && protects(o)) || Boolean(last?.stopLoss) || !symbol.includes('/') || /-[CP]$/.test(symbol)
        || last?.origin === 'strategy' || this.host.strategies().some((s) => s.status === 'running' && s.accounts.includes(id) && s.inputs.some((i) => i.symbol === symbol));
      if (covered) continue;
      const what = p ? `${p.amount > 0 ? 'long' : 'short'} ${Math.abs(p.amount)} ${symbol}, entry ${p.entry}` : `${symbol} bought at ${last?.average ?? last?.price}`;
      if (last?.origin === 'agent') this.host.wake(last.deskId, `The app looked for a stop and found none: ${what} on ${a.name}. Add one at a price that fits the plan, unless the user said they do not want a stop, or the plan does not need one. Then say what you did in one or two sentences.`, false);
      else this.host.notice('warn', `No stop on ${symbol}`, `${what} on ${a.name} has no stop order that this app can see. Set one, or ask the AI to.`);
    }
  }

  private lastClock = new Map<string, number>();

  tick(now = Date.now()) {
    this.missingStops(now);
    for (const v of this.views.values()) {
      if (!v.on || !v.events.includes('clock')) continue;
      const last = this.lastClock.get(v.id);
      if (last === undefined) this.lastClock.set(v.id, now);
      else if (now - last >= v.everyMinutes! * 60_000) {
        this.lastClock.set(v.id, now);
        this.emit('clock', {}, { only: v.id });
      }
    }
    const views = this.host.accounts();
    const equity = views.length && !views.some((x) => x.error || !x.dayStartUsd) ? Math.round(views.reduce((s, x) => s + x.equityUsd, 0) * 100) / 100 : undefined;
    const t = this.today;
    if (day(now) === t.day) {
      if (equity === undefined || equity === t.last) return;
      t.last = equity;
      t.equity ??= equity;
      return this.store.write('hooks-day.state', t);
    }
    if (t.last !== undefined && t.equity !== undefined) {
      const mine = this.host.orders().filter((r) => r.filled > 0 && day(r.filledAt ?? r.time) === t.day);
      const d = { date: t.day, startUsd: t.equity, equityUsd: t.last, changeUsd: Math.round((t.last - t.equity) * 100) / 100, orders: mine.length, feesUsd: Math.round(mine.reduce((s, r) => s + (r.feeUsd || 0), 0) * 100) / 100 };
      this.quietly('days.csv', csv([d.date, d.startUsd, d.equityUsd, d.changeUsd, d.orders, d.feesUsd]), 'date,start_usd,end_usd,change_usd,orders_filled,fees_usd');
      this.emit('day_ended', { day: d });
    }
    // Deposits and accounts added later count as change. The line says value, not profit.
    this.today = { day: day(now), equity: t.last ?? equity, last: equity ?? t.last };
    this.store.write('hooks-day.state', this.today);
  }

  close() {
    clearInterval(this.timer);
    for (const id of [...this.live.keys()]) this.unload(id);
  }
}

export const hookId = () => uid('hook');
