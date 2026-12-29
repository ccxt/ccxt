import type { AccountConfig, AccountView, Approval, Limits, OrderIntent, OrderRecord, Settings } from '../shared/types';
import { ExchangeBroker, PaperBroker, walkBook, type Broker, type BrokerState } from './brokers';
import { Markets, type Book } from './markets';
import { uid, type Store } from './store';

const UNKNOWN = 'Outcome unknown.';

/** Where an order came from. The gate treats these differently, so callers must be honest about it. */
export interface Origin {
  kind: 'user' | 'agent' | 'strategy';
  label: string;
  deskId?: string;
  /** This desk has read text from outside (news, MCP). Its AI then never trades a live account without a click. */
  tainted?: boolean;
}

export class RiskError extends Error {}

export interface Priced {
  valueUsd: number;
  estimate: number;
  reducing: boolean;
}

export const symbolAllowed = (limits: Limits, symbol: string) => {
  if (!limits.allowedSymbols.length) return true;
  const [base, rest = ''] = symbol.split('/');
  const quote = rest.split(':')[0];
  return limits.allowedSymbols.some((pattern) => {
    if (pattern === symbol) return true;
    const [b, q] = pattern.split('/');
    return pattern.includes('*') && (b === '*' || b === base) && (q === undefined || q === '*' || q === quote);
  });
};

/** Pure check, so it can be tested without an exchange. Throws a sentence the AI and the user can both act on. */
export function checkLimits(limits: Limits, order: Priced & { symbol: string }, usage: { todayUsd: number; lossUsd: number; lastMinute: number }) {
  const money = (v: number) => `$${v.toFixed(2)}`;
  if (!Number.isFinite(order.valueUsd) || order.valueUsd <= 0) throw new RiskError('Order value could not be worked out, so it was not sent.');
  if (!symbolAllowed(limits, order.symbol)) throw new RiskError(`${order.symbol} is not on this account's list of allowed markets.`);
  if (order.valueUsd > limits.maxOrderUsd) throw new RiskError(`Order is ${money(order.valueUsd)}. This account allows ${money(limits.maxOrderUsd)} per order.`);
  if (usage.lastMinute >= limits.maxOrdersPerMinute) throw new RiskError(`This account allows ${limits.maxOrdersPerMinute} orders a minute.`);
  if (order.reducing) return; // getting out of a position is never blocked by the daily caps
  if (usage.todayUsd + order.valueUsd > limits.maxDailyUsd) throw new RiskError(`This would bring today's trading to ${money(usage.todayUsd + order.valueUsd)}. The daily limit is ${money(limits.maxDailyUsd)}.`);
  if (usage.lossUsd >= limits.maxDailyLossUsd) throw new RiskError(`The account is down ${money(usage.lossUsd)} today, at or past its ${money(limits.maxDailyLossUsd)} stop. Only orders that reduce a position are allowed.`);
}

interface Account {
  config: AccountConfig;
  broker: Broker;
  state?: BrokerState;
  view?: AccountView;
  error?: string;
  refreshed: number;
}

export interface OrderHooks {
  settings(): Settings;
  approve(request: Omit<Approval, 'id' | 'expires'>): Promise<boolean>;
  notice(level: 'info' | 'warn' | 'critical', title: string, text: string, deskId?: string): void;
  changed(what: 'accounts' | 'orders'): void;
}

const midnight = () => new Date().setUTCHours(0, 0, 0, 0);

/** The only path from anything in the app to an exchange. */
export class Orders {
  readonly accounts = new Map<string, Account>();
  readonly records: OrderRecord[];
  private dayStart: Record<string, { day: number; usd: number }>;
  private queue = new Map<string, Promise<unknown>>();
  private pending: { account: string; time: number; usd: number }[] = [];
  private timer = setInterval(() => void this.poll(), 4_000);

  constructor(private store: Store, private markets: Markets, private hooks: OrderHooks) {
    const latest = new Map<string, OrderRecord>();
    for (const r of store.readLines<OrderRecord>('orders.jsonl', 4000)) latest.set(r.id, r);
    this.records = [...latest.values()];
    this.dayStart = store.read('day-start.json', {});
  }

  setAccount(config: AccountConfig, secrets: Record<string, string> = {}) {
    void this.accounts.get(config.id)?.broker.close();
    const broker = config.env === 'paper' ? new PaperBroker(config, this.markets, this.store) : new ExchangeBroker(config, secrets, this.markets);
    this.accounts.set(config.id, { config, broker, refreshed: 0 });
    void this.refresh(config.id);
  }

  updateLimits(id: string, limits: Limits) {
    const account = this.find(id);
    account.config = { ...account.config, limits };
    if (account.view) account.view = { ...account.view, limits };
    this.hooks.changed('accounts');
  }

  async removeAccount(id: string) {
    await this.accounts.get(id)?.broker.close();
    this.accounts.delete(id);
    this.hooks.changed('accounts');
  }

  find(ref: string): Account {
    const account = this.accounts.get(ref) ?? [...this.accounts.values()].find((a) => a.config.name.toLowerCase() === ref.toLowerCase());
    if (!account) throw new Error(`No account "${ref}". Accounts: ${[...this.accounts.values()].map((a) => a.config.name).join(', ') || 'none'}`);
    return account;
  }

  private usage(account: Account) {
    const id = account.config.id;
    const start = midnight();
    const today = this.records.filter((r) => r.account === id && r.time >= start && (r.status !== 'rejected' || r.error?.startsWith(UNKNOWN)));
    // An unfilled canceled order did not use up the day's allowance.
    const used = today.reduce((s, r) => s + (r.status === 'canceled' ? r.valueUsd * (r.filled / r.amount) : r.valueUsd), 0);
    const waiting = this.pending.filter((p) => p.account === id);
    const equity = account.view?.equityUsd ?? 0;
    return {
      todayUsd: used + waiting.reduce((s, p) => s + p.usd, 0),
      lossUsd: Math.max(0, (this.dayStart[id]?.usd ?? equity) - equity),
      lastMinute: today.filter((r) => r.time > Date.now() - 60_000).length + waiting.length,
    };
  }

  async price(account: Account, intent: OrderIntent): Promise<Priced> {
    const { exchange } = account.config;
    if (!(intent.amount > 0) || !Number.isFinite(intent.amount)) throw new RiskError('Amount must be a positive number.');
    if (intent.type === 'limit' && !(intent.price! > 0)) throw new RiskError('A limit order needs a price.');
    const market = await this.markets.market(exchange, intent.symbol);
    const spec = { id: '', kind: 'book' as const, exchange, symbol: intent.symbol };
    const book: Book = await this.markets.read(spec);
    if (this.markets.age(spec) > 60_000) throw new RiskError(`Prices for ${intent.symbol} are ${Math.round(this.markets.age(spec) / 1000)} s old, so the order was not sent.`);
    const levels = intent.side === 'buy' ? book.asks : book.bids;
    const best = levels[0]?.[0];
    if (!best) throw new RiskError(`Nobody is quoting ${intent.symbol} right now.`);
    let estimate = best;
    if (intent.type === 'market') {
      const walk = walkBook(levels, intent.amount);
      if (walk.filled < intent.amount * 0.999) throw new RiskError(`The visible book is too thin for a market order of ${intent.amount}. Use a limit order or a smaller size.`);
      estimate = walk.average;
      const slip = Math.abs(estimate / best - 1);
      if (slip > 0.02 && !market.prediction) throw new RiskError(`A market order this size would slip ${(slip * 100).toFixed(1)}% through the book. Use a limit order or a smaller size.`);
    } else {
      estimate = intent.price!;
      const bad = intent.side === 'buy' ? estimate > best * 1.05 : estimate < best * 0.95;
      if (bad && !market.prediction) throw new RiskError(`Limit price ${estimate} is more than 5% through the market (${best}). That looks like a typing mistake.`);
    }
    const min = market.limits?.amount?.min;
    if (min && intent.amount < min) throw new RiskError(`${intent.symbol} on ${exchange} needs at least ${min}.`);
    const unit = await this.markets.usd(exchange, market.contract ? (market.inverse ? 'USD' : market.settle) : market.quote);
    const valueUsd = intent.amount * (market.contractSize ?? 1) * (market.inverse ? 1 : estimate) * unit;
    const minCost = market.limits?.cost?.min;
    if (minCost && !market.contract && intent.amount * estimate < minCost) throw new RiskError(`${intent.symbol} on ${exchange} needs an order worth at least ${minCost} ${market.quote}.`);
    const position = account.state?.positions.find((p) => p.symbol === intent.symbol);
    const reducing = market.contract
      ? Boolean(position && Math.sign(position.amount) === (intent.side === 'sell' ? 1 : -1) && Math.abs(position.amount) >= intent.amount * 0.999)
      : intent.side === 'sell' && (account.state?.balances.find((b) => b.asset === market.base)?.total ?? 0) >= intent.amount * 0.999;
    return { valueUsd, estimate, reducing };
  }

  private check(account: Account, intent: OrderIntent, priced: Priced, origin: Origin) {
    const halted = this.hooks.settings().halted;
    if (halted && origin.kind !== 'user') throw new RiskError(`Trading is halted (${halted.reason}). Only the user can resume it.`);
    if (account.config.env !== 'paper' && !account.view) throw new RiskError(`${account.config.name} has not reported a balance yet${account.error ? ` (${account.error})` : ''}, so its limits cannot be checked.`);
    checkLimits(account.config.limits, { ...priced, symbol: intent.symbol }, this.usage(account));
  }

  /**
   * Orders that belong together (the two legs of an arbitrage) are checked as a set before any is sent,
   * then sent at the same moment.
   */
  async submit(intents: OrderIntent[], origin: Origin): Promise<OrderRecord[]> {
    if (!intents.length || intents.length > 10) throw new RiskError('Send between 1 and 10 orders at a time.');
    const accounts = intents.map((i) => this.find(i.account));
    const legs = intents.map((intent, i) => ({ intent: { ...intent, account: accounts[i].config.id }, account: accounts[i], priced: undefined as Priced | undefined }));
    const ids = [...new Set(accounts.map((a) => a.config.id))].sort();
    let release = await this.lock(ids);
    const reserved: { account: string; time: number; usd: number }[] = [];
    const checkAll = async () => {
      this.pending = this.pending.filter((p) => !reserved.includes(p));
      reserved.length = 0;
      for (const leg of legs) {
        leg.priced = await this.price(leg.account, leg.intent);
        this.check(leg.account, leg.intent, leg.priced, origin);
        const hold = { account: leg.account.config.id, time: Date.now(), usd: leg.priced.reducing ? 0 : leg.priced.valueUsd };
        reserved.push(hold);
        this.pending.push(hold);
      }
    };
    try {
      await checkAll();
      const live = legs.filter((l) => l.account.config.env !== 'paper');
      const needsClick = origin.kind !== 'user' && live.some((l) => l.account.config.limits.mode === 'ask' || (origin.tainted && l.account.config.env === 'live'));
      if (needsClick) {
        // Do not hold the account while a person decides: their own orders must still get through.
        this.pending = this.pending.filter((p) => !reserved.includes(p));
        release();
        const ok = await this.hooks.approve({
          kind: 'order',
          deskId: origin.deskId,
          title: legs.length === 1 ? `${legs[0].intent.side === 'buy' ? 'Buy' : 'Sell'} ${legs[0].intent.symbol}` : `${legs.length} orders together`,
          why: intents.map((i) => i.reason).filter(Boolean).join(' '),
          lines: legs.flatMap((l) => [
            { label: `${l.account.config.name} (${l.account.config.env})`, value: `${l.intent.side} ${l.intent.amount} ${l.intent.symbol} ${l.intent.type === 'limit' ? `at ${l.intent.price}` : 'at market'}` },
            { label: 'Value', value: `$${l.priced!.valueUsd.toFixed(2)}, estimated price ${l.priced!.estimate.toPrecision(7)}` },
          ]),
        });
        if (!ok) throw new RiskError('The user did not approve this order.');
        release = await this.lock(ids);
        await checkAll(); // the market, the limits or the halt switch may have moved while waiting
      }
      const results = await Promise.all(legs.map((leg) => this.send(leg.account, leg.intent, leg.priced!, origin)));
      const failed = results.filter((r) => r.status === 'rejected');
      if (failed.length && failed.length < results.length) {
        this.hooks.notice('critical', 'Only part of a paired trade went through', `${results.filter((r) => r.status !== 'rejected').map((r) => `${r.side} ${r.filled}/${r.amount} ${r.symbol} went through`).join('; ')}. ${failed.map((r) => `${r.side} ${r.symbol} failed: ${r.error}`).join('; ')}. You are holding an unhedged position.`, origin.deskId);
      }
      return results;
    } finally {
      this.pending = this.pending.filter((p) => !reserved.includes(p));
      release();
      for (const id of ids) void this.refresh(id);
    }
  }

  /** One submission at a time per account, otherwise two could each fit a limit that they break together. */
  private async lock(ids: string[]) {
    const previous = ids.map((id) => this.queue.get(id));
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    for (const id of ids) this.queue.set(id, gate);
    await Promise.allSettled(previous);
    return release;
  }

  private async send(account: Account, intent: OrderIntent, priced: Priced, origin: Origin): Promise<OrderRecord> {
    const record: OrderRecord = { ...intent, id: uid('ord'), status: 'open', filled: 0, feeUsd: 0, valueUsd: priced.valueUsd, source: origin.label, time: Date.now() };
    // Journal before sending, so a crash in between still leaves a trace of what was attempted.
    this.store.append('journal.jsonl', { event: 'send', origin, order: record });
    try {
      Object.assign(record, await account.broker.place(intent));
      if (record.filled) record.filledAt = Date.now();
    } catch (e: any) {
      const unknown = ['RequestTimeout', 'NetworkError', 'ExchangeNotAvailable'].includes(e.constructor?.name);
      record.error = `${e.constructor?.name ?? 'Error'}: ${String(e.message).slice(0, 400)}`;
      record.status = 'rejected';
      if (unknown) {
        // Never retry this: the exchange may have accepted the order before the connection dropped.
        record.error = `${UNKNOWN} ${record.error}`;
        this.hooks.notice('critical', 'An order may or may not have gone through', `${intent.side} ${intent.amount} ${intent.symbol} on ${account.config.name}. The connection failed before the exchange answered. Check open orders and positions there before trading again.`, origin.deskId);
      }
    }
    this.records.push(record);
    this.persist(record);
    return record;
  }

  private persist(record: OrderRecord) {
    this.store.append('orders.jsonl', record);
    this.store.append('journal.jsonl', { event: 'result', time: Date.now(), order: record });
    this.hooks.changed('orders');
  }

  async cancel(id: string) {
    const record = this.records.find((r) => r.id === id || r.exchangeId === id);
    if (record) {
      const account = this.find(record.account);
      await account.broker.cancel(record.exchangeId!, record.symbol);
      Object.assign(record, await account.broker.status(record.exchangeId!, record.symbol).catch(() => ({ status: 'canceled' as const })));
      this.persist(record);
      void this.refresh(record.account);
      return record;
    }
    for (const account of this.accounts.values()) {
      const open = account.state?.open.find((o) => o.exchangeId === id);
      if (!open) continue;
      await account.broker.cancel(id, open.symbol);
      void this.refresh(account.config.id);
      return { ...open, status: 'canceled' };
    }
    throw new Error(`No open order ${id}`);
  }

  async cancelAll(): Promise<{ canceled: number; failed: string[] }> {
    const failed: string[] = [];
    let canceled = 0;
    await Promise.all([...this.accounts.values()].map(async (account) => {
      await this.refresh(account.config.id);
      if (account.error) failed.push(`${account.config.name}: ${account.error}`);
      for (const o of account.state?.open ?? []) {
        try {
          await account.broker.cancel(o.exchangeId, o.symbol);
          canceled++;
        } catch (e: any) {
          failed.push(`${account.config.name} ${o.symbol} ${o.exchangeId}: ${e.message}`);
        }
      }
      await this.refresh(account.config.id);
    }));
    return { canceled, failed };
  }

  private async poll() {
    // Resting orders can fill at any moment, so an account that has some is read more often.
    for (const account of this.accounts.values()) {
      const waiting = account.state?.open.length || this.records.some((r) => r.account === account.config.id && r.status === 'open');
      if (waiting || Date.now() - (account.refreshed ?? 0) > 14_000) await this.refresh(account.config.id);
    }
  }

  async refresh(id: string) {
    const account = this.accounts.get(id);
    if (!account) return;
    try {
      for (const record of this.records.filter((r) => r.account === id && r.status === 'open')) {
        const now = await account.broker.status(record.exchangeId!, record.symbol).catch(() => undefined);
        if (now && (now.status !== record.status || now.filled !== record.filled)) {
          if (now.filled > record.filled) record.filledAt = Date.now();
          Object.assign(record, now);
          this.persist(record);
          if (now.status === 'filled') this.hooks.notice('info', 'Order filled', `${record.side} ${record.filled} ${record.symbol} at ${record.average?.toPrecision(7)} on ${account.config.name}`);
        }
      }
      const state = await account.broker.state();
      const balances = await Promise.all(state.balances.map(async (b) => {
        const usd = Markets.isPrediction(account.config.exchange) && b.asset !== 'USDC'
          ? await this.markets.read({ id: '', kind: 'book', exchange: account.config.exchange, symbol: b.asset }).then((k: Book) => (k.bids[0]?.[0] ?? 0) * b.total, () => 0)
          : (await this.markets.usd(account.config.exchange, b.asset).catch(() => 0)) * b.total;
        return { ...b, usd };
      }));
      account.state = state;
      account.error = undefined;
      const equityUsd = balances.reduce((s, b) => s + b.usd, 0) + state.positions.reduce((s, p) => s + p.unrealizedUsd, 0);
      const day = midnight();
      if (this.dayStart[id]?.day !== day) {
        this.dayStart[id] = { day, usd: equityUsd };
        this.store.write('day-start.json', this.dayStart);
      }
      account.view = {
        id,
        name: account.config.name,
        exchange: account.config.exchange,
        env: account.config.env,
        limits: account.config.limits,
        equityUsd,
        dayStartUsd: this.dayStart[id].usd,
        usedTodayUsd: this.usage(account).todayUsd,
        balances: balances.filter((b) => b.usd > 0.01 || b.asset in { USDT: 1, USDC: 1, USD: 1 }).sort((a, b) => b.usd - a.usd),
        positions: state.positions,
        openOrders: state.open.map((o) => {
          const known = this.records.find((r) => r.exchangeId === o.exchangeId);
          return known ?? { id: o.exchangeId, exchangeId: o.exchangeId, account: id, symbol: o.symbol, side: o.side, type: 'limit' as const, amount: o.amount, price: o.price, filled: o.filled, status: 'open' as const, feeUsd: 0, valueUsd: 0, source: 'outside this app', time: o.time };
        }),
      };
    } catch (e: any) {
      account.error = `${e.constructor?.name ?? 'Error'}: ${String(e.message).slice(0, 300)}`;
      // OKX keeps its regions apart, so a good key looks missing when it is used on the wrong one.
      if (account.config.exchange === 'okx' && account.error.includes('50119')) account.error = 'OKX does not know this key. If the account is from Europe, add it as "myokx" instead. If it is from the US, add it as "okxus".';
    }
    account.refreshed = Date.now();
    this.hooks.changed('accounts');
  }

  views(): AccountView[] {
    return [...this.accounts.values()].map((a) => ({
      ...(a.view ?? { id: a.config.id, name: a.config.name, exchange: a.config.exchange, env: a.config.env, limits: a.config.limits, equityUsd: 0, dayStartUsd: 0, usedTodayUsd: 0, balances: [], positions: [], openOrders: [] }),
      error: a.error,
    }));
  }

  async close() {
    clearInterval(this.timer);
    await Promise.allSettled([...this.accounts.values()].map((a) => a.broker.close()));
  }
}
