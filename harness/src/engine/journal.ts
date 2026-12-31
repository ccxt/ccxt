import { isMoney, readLedger, summarise, type Fill, type Funding, type JournalEvent, type JournalView, type OrderNote } from '../shared/journal';
import type { AccountConfig, AccountView, OrderRecord } from '../shared/types';
import type { Broker, Booked, PastTrade } from './brokers';
import { Markets } from './markets';
import type { Store } from './store';

const DAY = 86_400_000;
const FIRST_LOOK = 90;

export interface JournalHost {
  account(id: string): { config: AccountConfig; broker: Broker } | undefined;
  views(): AccountView[];
  records(): OrderRecord[];
}

interface State {
  /** The journal is complete from here on, as far as the exchange tells. */
  since: number;
  synced?: number;
  before?: Record<string, number>;
  missing?: string[];
}

/** Keeps every fill, fee and funding payment of every account in plain files, one line each. */
export class Journal {
  private events = new Map<string, JournalEvent[]>();
  private ids = new Map<string, Set<string>>();
  private state: Record<string, State>;
  private busy = new Map<string, Promise<void>>();
  private errors = new Map<string, string>();
  private due = new Map<string, NodeJS.Timeout>();
  private timer = setInterval(() => { for (const a of this.host.views()) if (a.env !== 'paper') void this.sync(a.id); }, 30 * 60_000);

  constructor(private store: Store, private markets: Markets, private host: JournalHost) {
    this.state = store.read('journal/state.json', {});
  }

  private load(id: string) {
    let list = this.events.get(id);
    if (!list) {
      list = this.store.readLines<JournalEvent>(`journal/${id}.jsonl`);
      this.events.set(id, list);
      this.ids.set(id, new Set(list.map((e) => e.id)));
    }
    return list;
  }

  private add(id: string, events: JournalEvent[]) {
    const list = this.load(id);
    const ids = this.ids.get(id)!;
    const fresh = events.filter((e) => !ids.has(e.id) && ids.add(e.id));
    for (const e of fresh) {
      list.push(e);
      this.store.append(`journal/${id}.jsonl`, e);
    }
  }

  private save() {
    this.store.write('journal/state.json', this.state);
  }

  /** An account is there. The first time, its past is read. */
  async connect(id: string) {
    const account = this.host.account(id);
    if (!account) return;
    if (!this.state[id]) for (const r of this.host.records()) if (r.account === id) await this.order(r).catch(() => {});
    if (account.config.env !== 'paper') return this.sync(id);
    if (this.state[id] || !account.broker.past) return;
    // A paper account from before the journal existed: its last orders are still known.
    const { trades, positions } = account.broker.past();
    const listed = new Set(this.load(id).flatMap((e) => (e.kind === 'fill' ? [e.order] : [])));
    const fills = await Promise.all(trades.filter((t) => !listed.has(t.order)).map((t) => this.fill(account.config.exchange, t)));
    this.add(id, fills);
    const list = this.load(id);
    const contracts = list.some((e) => e.symbol.includes(':'));
    this.state[id] = {
      since: Math.min(Date.now(), ...list.map((e) => e.time)), synced: Date.now(), before: this.before(id, positions),
      missing: contracts ? [`Funding before ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} was not written down, so it is not included.`] : [],
    };
    this.save();
  }

  /** What was already open when the known fills start. */
  private before(id: string, positions: Record<string, number>) {
    const flow: Record<string, number> = {};
    const list = this.load(id);
    const listed = new Set(list.flatMap((e) => (e.kind === 'fill' && e.order ? [e.order] : [])));
    for (const e of list) if (e.kind !== 'funding' && e.contract && !(e.kind === 'order' && listed.has(e.order!))) flow[e.symbol] = (flow[e.symbol] ?? 0) + (e.side === 'buy' ? e.amount : -e.amount);
    const out: Record<string, number> = {};
    for (const symbol of new Set([...Object.keys(flow), ...Object.keys(positions)])) {
      const n = (positions[symbol] ?? 0) - (flow[symbol] ?? 0);
      if (Math.abs(n) > 1e-9 * Math.max(1, Math.abs(positions[symbol] ?? 0), Math.abs(flow[symbol] ?? 0))) out[symbol] = n;
    }
    return out;
  }

  private async fill(exchange: string, t: PastTrade): Promise<Fill> {
    const { fees, quote, base, ...rest } = t;
    const unit = await this.markets.usdAt(exchange, quote, t.time);
    let feeUsd = 0;
    let feeBase = 0;
    for (const f of fees) {
      if (f.currency === base && !t.contract) {
        feeBase += f.cost;
        feeUsd += f.cost * t.price * unit;
      } else feeUsd += f.cost * (f.currency === quote ? unit : await this.markets.usdAt(exchange, f.currency, t.time));
    }
    return { kind: 'fill', ...rest, base, quote, unit, feeUsd, ...(feeBase && { feeBase }) };
  }

  /** The paper exchange did something. */
  booked(id: string, e: Booked) {
    this.add(id, [e]);
  }

  /** The app's own record of an order that traded. It says who did it and why. */
  async order(r: OrderRecord) {
    if (!(r.filled > 0) || !r.exchangeId) return;
    const account = this.host.account(r.account);
    if (!account) return;
    const { exchange } = account.config;
    const m = await this.markets.market(exchange, r.symbol);
    const time = r.filledAt ?? r.time;
    const quote = m.contract ? m.settle : m.quote;
    const origin = r.origin ?? (r.source === 'You' ? 'user' : /^(exit of another|outside)/.test(r.source) ? 'outside' : 'agent');
    const note: OrderNote = {
      kind: 'order', id: `order:${r.exchangeId}`, order: r.exchangeId, time, symbol: r.symbol, side: r.side, amount: r.filled, price: r.average ?? r.price ?? 0,
      ...(m.contract ? { contract: true, size: m.contractSize ?? 1, inverse: Boolean(m.inverse && !m.option) } : { base: m.base }), quote, unit: await this.markets.usdAt(exchange, quote, time), feeUsd: r.feeUsd,
      origin, source: origin === 'outside' ? 'Outside this app' : r.source, reason: r.reason,
    };
    this.add(r.account, [note]);
    if (account.config.env !== 'paper') this.soon(r.account);
  }

  /** Something traded. The exchange needs a moment until it lists the fills. */
  soon(id: string) {
    if (this.due.has(id) || !this.host.account(id)?.broker.history) return;
    this.due.set(id, setTimeout(() => { this.due.delete(id); void this.sync(id); }, 5000));
  }

  /** Reads what is new from the exchange, or goes further back when asked for more days. */
  sync(id: string, days?: number): Promise<void> {
    const running = this.busy.get(id);
    if (running) return days ? running.then(() => this.sync(id, days)) : running;
    const work = this.read(id, days).then(() => void this.errors.delete(id), (e) => void this.errors.set(id, String(e.message).slice(0, 200))).finally(() => this.busy.delete(id));
    this.busy.set(id, work);
    return work;
  }

  private async read(id: string, days?: number) {
    const account = this.host.account(id);
    if (!account?.broker.history) return;
    const old = this.state[id];
    const wanted = Date.now() - (days ?? FIRST_LOOK) * DAY;
    const whole = !old?.synced || wanted < old.since - DAY;
    const list = this.load(id);
    const view = this.host.views().find((v) => v.id === id);
    const symbols = new Set([...list.map((e) => e.symbol), ...this.host.records().filter((r) => r.account === id).map((r) => r.symbol), ...(view?.positions ?? []).map((p) => p.symbol)]);
    const assets = (view?.balances ?? []).filter((b) => b.usd > 1 && !isMoney(b.asset)).slice(0, 30).map((b) => b.asset);
    const started = Date.now();
    const past = await account.broker.history(whole ? wanted : old.synced! - 60 * 60_000, [...symbols], assets);
    const { exchange } = account.config;
    const fills: JournalEvent[] = [];
    for (const t of past.trades) fills.push(await this.fill(exchange, t));
    for (const f of past.funding) fills.push({ kind: 'funding', id: f.id, time: f.time, symbol: f.symbol, usd: f.amount * (await this.markets.usdAt(exchange, f.currency, f.time)) } satisfies Funding);
    if (!this.host.account(id)) return; // removed meanwhile
    this.add(id, fills);
    this.state[id] = {
      since: whole ? wanted : old.since, synced: started,
      before: whole ? (past.positions ? this.before(id, past.positions) : {}) : old.before,
      missing: whole ? past.missing : [...new Set([...(old.missing ?? []), ...past.missing])],
    };
    this.save();
  }

  /** `scope` is "real", "practice", or the id or name of one account. Real and practice money are never added up. */
  view({ days = 30, scope }: { days?: number; scope?: string } = {}): JournalView {
    const all = this.host.views();
    const chosen = scope ?? (all.some((a) => a.env === 'live') ? 'real' : 'practice');
    const one = all.find((a) => a.id === chosen || a.name.toLowerCase() === chosen.toLowerCase());
    if (!one && chosen !== 'real' && chosen !== 'practice') throw new Error(`No account "${chosen}". Accounts: ${all.map((a) => a.name).join(', ')}. Or use "real" or "practice" for all of one kind.`);
    const views = one ? [one] : all.filter((a) => (a.env === 'live') === (chosen === 'real'));
    const ledger = readLedger(views.map((v) => ({ id: v.id, name: v.name, before: this.state[v.id]?.before, events: this.load(v.id) })));
    const to = Date.now();
    const from = to - days * DAY;
    const name = (id: string) => all.find((a) => a.id === id)?.name ?? id;
    const result = summarise(ledger, from, to, name);
    const missing: string[] = [];
    const say = (v: AccountView, text: string) => missing.push(views.length > 1 ? `${v.name}: ${text}` : text);
    let openUsd = 0;
    for (const v of views) {
      const s = this.state[v.id];
      const error = this.errors.get(v.id);
      if (error) say(v, `The exchange did not give its history (${error}). What the app itself recorded is included.`);
      if (v.env !== 'paper' && s?.synced && from < s.since - DAY) say(v, `Trades before ${new Date(s.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} are not included.`);
      if (!s && !this.busy.has(v.id) && !error && v.env !== 'paper') say(v, 'Its history has not been read yet.');
      for (const m of s?.missing ?? []) say(v, m);
      const lost = new Map<string, number>();
      for (const u of ledger.unmatched) if (u.account === v.id && u.time >= from) lost.set(u.asset, (lost.get(u.asset) ?? 0) + u.usd);
      for (const [asset, usd] of lost) say(v, `${asset} worth $${usd.toLocaleString('en-US', { maximumFractionDigits: 2 })} was ${asset.includes(':') ? 'closed' : 'sold'} that was ${asset.includes(':') ? 'opened' : 'bought or sent in'} before the journal starts. What it cost is not known, so that profit or loss is left out.`);
      openUsd += v.positions.reduce((t, p) => t + p.unrealizedUsd, 0);
      for (const lot of ledger.open) {
        const b = !lot.contract && lot.account === v.id && v.balances.find((x) => x.asset === lot.asset);
        if (b && b.total > 0) openUsd += Math.min(lot.amount, b.total) * (b.usd / b.total - lot.entry);
      }
    }
    return {
      ...result, scope: one?.id ?? chosen, openUsd, missing, trips: result.trips.slice(0, 300),
      accounts: views.map((v) => ({ id: v.id, name: v.name, env: v.env, exchange: v.exchange, since: this.state[v.id]?.since, synced: this.state[v.id]?.synced, busy: this.busy.has(v.id), error: this.errors.get(v.id) })),
    };
  }

  /** Waits for a reading in progress, so a question asked right after connecting gets a full answer. */
  async settled(ms = 20_000) {
    await Promise.race([Promise.allSettled([...this.busy.values()]), new Promise((r) => setTimeout(r, ms).unref())]);
  }

  close() {
    clearInterval(this.timer);
    for (const t of this.due.values()) clearTimeout(t);
  }
}
