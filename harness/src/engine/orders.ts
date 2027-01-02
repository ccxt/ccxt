import { describeOrder, isExit, isTrailing, isWaiting } from '../shared/order';
import type { AccountConfig, AccountView, Approval, Limits, LossCount, OrderIntent, OrderRecord, OrderSupport, Settings } from '../shared/types';
import { lossText, LossStop } from './lossstop';
import { ExchangeBroker, PaperBroker, walkBook, type Booked, type Broker, type BrokerState } from './brokers';
import { Markets, type Book } from './markets';
import type { Route } from './proxy';
import { uid, type Store } from './store';

const UNKNOWN = 'Outcome unknown.';

/** Where an order came from. The gate treats these differently, so callers must be honest about it. */
export interface Origin {
  kind: 'user' | 'agent' | 'strategy';
  label: string;
  deskId?: string;
  /** This desk has read text from outside (news, MCP). Its AI then never trades a live account without a click. */
  tainted?: boolean;
  /** A hook sent it. It may only close or protect. */
  closingOnly?: boolean;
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

/** Settings that would change what the limits were checked against. Anything else in exchangeParams is shown to the user. */
const OWN_FIELDS = new Set(['symbol', 'instid', 'instrument', 'instrumentname', 'contract', 'contractcode', 'currencypair', 'market', 'pair', 'coin', 'productid', 'side', 'direction', 'posside', 'quantity', 'qty', 'orderqty', 'sz', 'size', 'basesize', 'quotesize', 'amount', 'volume', 'vol', 'cost', 'funds', 'notional', 'quoteorderqty', 'quoteqty', 'px', 'price', 'leverage', 'lever', 'account', 'accountid', 'subaccount', 'subaccountid', 'user', 'vaultaddress', 'address', 'method', 'tgtccy', 'marketunit', 'reduceonly', 'closefraction', 'closeposition', 'closeorder', 'apikey', 'recvwindow']);

/** A price that is already behind the market would fire at once, which is never what was meant. */
export function checkTriggers(o: OrderIntent, mid: number) {
  const buying = o.side === 'buy';
  if (o.triggerPrice !== undefined) {
    o.triggerDirection ??= o.triggerPrice > mid ? 'above' : 'below';
    if (o.triggerDirection === 'above' ? o.triggerPrice <= mid : o.triggerPrice >= mid) throw new RiskError(`The price is ${mid}, so a trigger ${o.triggerDirection} ${o.triggerPrice} would fire at once.`);
  }
  for (const [name, price, above] of [['stop loss', o.stopLossPrice, buying], ['take profit', o.takeProfitPrice, !buying]] as const) {
    if (price !== undefined && (above ? price <= mid : price >= mid)) throw new RiskError(`The price is ${mid}, so this ${name} at ${price} would fire at once. To ${o.side}, it has to be ${above ? 'above' : 'below'} the price.`);
  }
  if (o.trailingAmount !== undefined && o.trailingAmount >= mid * 0.5) throw new RiskError(`trailingAmount ${o.trailingAmount} is a distance in price, and it is more than half the price (${mid}).`);
}

/** Refuses combinations that make no sense or that this market does not take. Pure, so it can be tested without an exchange. */
export function checkShape(o: OrderIntent, support: OrderSupport, maxLeverage: number, now = Date.now()) {
  const no = (text: string): never => { throw new RiskError(text); };
  for (const key of ['price', 'triggerPrice', 'stopLossPrice', 'takeProfitPrice', 'trailingPercent', 'trailingAmount', 'trailingTriggerPrice', 'icebergAmount', 'leverage', 'expiresAt'] as const) {
    if (o[key] !== undefined && !(Number.isFinite(o[key]) && o[key]! > 0)) no(`${key} must be a positive number.`);
  }
  for (const e of [o.stopLoss, o.takeProfit]) if (e && !(e.triggerPrice > 0 && (e.price === undefined || e.price > 0))) no('stopLoss and takeProfit need a positive triggerPrice.');
  const conditions = [o.triggerPrice !== undefined, isExit(o), isTrailing(o)].filter(Boolean).length;
  if (conditions > 1) no('An order can wait for one thing: a trigger price, a stop loss or take profit, or a trailing stop. Send them as separate orders.');
  if (o.trailingPercent !== undefined && o.trailingAmount !== undefined) no('Give a trailing stop a percent or an amount, not both.');
  if (o.trailingPercent !== undefined && o.trailingPercent >= 50) no('trailingPercent is in percent, so 1 means 1%. Values of 50 or more are refused.');
  if (o.trailingTriggerPrice !== undefined && !isTrailing(o)) no('trailingTriggerPrice needs trailingPercent or trailingAmount.');
  if ((o.stopLoss || o.takeProfit) && (isExit(o) || isTrailing(o))) no('This order already closes something, so it cannot carry a stopLoss or takeProfit of its own.');
  if (o.postOnly && (o.type !== 'limit' || ['IOC', 'FOK'].includes(o.timeInForce ?? ''))) no('postOnly only works on limit orders that rest in the book.');
  if (o.icebergAmount !== undefined && (o.type !== 'limit' || o.icebergAmount >= o.amount)) no('icebergAmount needs a limit order larger than the part it shows.');
  if (o.timeInForce === 'GTD' ? !(o.expiresAt! > now) : o.expiresAt !== undefined) no('timeInForce GTD and a future expiresAt in ms belong together.');
  if (o.hedged && !['swap', 'future'].includes(support.market)) no('hedged is for perpetuals and futures.');
  if (o.leverage !== undefined && !['swap', 'future'].includes(support.market)) no('leverage is for perpetuals and futures.');
  if (o.leverage !== undefined && o.leverage > maxLeverage) no(`This account allows up to ${maxLeverage}x leverage. Only the user can change that, in Settings.`);
  if (o.leverage !== undefined && support.maxLeverage && o.leverage > support.maxLeverage) no(`${o.symbol} allows up to ${support.maxLeverage}x leverage.`);
  if (o.marginMode && maxLeverage <= 1 && support.market === 'spot') no('Borrowing is off for this account, because its leverage limit is 1.');
  for (const [key, value] of Object.entries(o.exchangeParams ?? {})) {
    if (OWN_FIELDS.has(key.toLowerCase().replace(/[^a-z]/g, ''))) no(`exchangeParams cannot set "${key}". Use the order's own fields, which are checked against the limits.`);
    if (!['string', 'number', 'boolean'].includes(typeof value)) no(`exchangeParams.${key} must be text, a number or true/false.`);
  }
  if (support.market === 'prediction') {
    if (isWaiting(o) || o.stopLoss || o.takeProfit || o.exchangeParams || o.timeInForce || o.icebergAmount) no('Prediction markets take plain market and limit orders here.');
    return;
  }
  if (!support.known) return;
  const offers = Object.entries({ 'trigger orders': support.trigger, 'stop loss': support.stopLoss, 'take profit': support.takeProfit, 'stop loss or take profit attached to an entry': support.attached, 'trailing stops': support.trailing, 'iceberg orders': support.iceberg }).filter(([, v]) => v).map(([k]) => k);
  const need = (ok: boolean, what: string) => { if (!ok) no(`This exchange does not take ${what} on ${o.symbol}. It takes: ${['market and limit orders', ...offers].join(', ')}.`); };
  need(o.triggerPrice === undefined || support.trigger, 'trigger orders');
  need(o.stopLossPrice === undefined || support.stopLoss, 'stop loss orders');
  need(o.takeProfitPrice === undefined || support.takeProfit, 'take profit orders');
  need(o.stopLossPrice === undefined || o.takeProfitPrice === undefined || support.both, 'a stop loss and a take profit in one order (send two orders)');
  need(!isTrailing(o) || support.trailing, 'trailing stops');
  need(!(o.stopLoss || o.takeProfit) || support.attached, 'a stop or target attached to an entry (place the entry, then send stopLossPrice or takeProfitPrice orders once it has filled)');
  need(o.icebergAmount === undefined || support.iceberg, 'iceberg orders');
  if (o.timeInForce && o.timeInForce !== 'GTC' && !support.timeInForce.includes(o.timeInForce)) no(`This exchange does not take ${o.timeInForce} on ${o.symbol}. It takes: ${['GTC', ...support.timeInForce].join(', ')}.`);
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
  /** What the exchange did with orders the user approved. */
  carriedOut?(text: string): void;
  notice(level: 'info' | 'warn' | 'critical', title: string, text: string, deskId?: string): void;
  changed(what: 'accounts' | 'orders'): void;
  /** The user's own checks, for orders that open something. They can only refuse or ask. */
  before?(order: OrderIntent & { valueUsd: number; by: string; source: string }): Promise<{ block?: string; ask: string[] }>;
  /** An order got a new status. */
  order?(event: 'order_placed' | 'order_filled' | 'order_canceled' | 'order_rejected', record: OrderRecord): void;
  /** A paper account booked a fill or funding. */
  booked?(account: string, e: Booked): void;
  /** The total-loss stop of an account changed what it remembers. Kept with the limits. */
  lossCount?(account: string, count: LossCount): void;
  stopStrategies?(account: string, why: string): void;
  /** For whoever looks after open orders and positions. */
  guard?: {
    flowed(account: string, symbol: string, signed: number): void;
    order(before: { status: string; filled: number }, record: OrderRecord): void;
    canceling(exchangeId: string): void;
    seen(view: AccountView, state: BrokerState): void;
    failed(account: AccountConfig, error: string): void;
  };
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
  /** How much of each order has been counted as filled. */
  private counted = new Map<string, number>();
  private told = new Map<string, OrderRecord['status']>();
  /** What each asset was last worth, for the moments when nobody quotes it. */
  private known: Record<string, { usd: number; time: number }>;
  private knownSaved = 0;
  readonly lossStop: LossStop;

  constructor(private store: Store, private markets: Markets, private hooks: OrderHooks) {
    const latest = new Map<string, OrderRecord>();
    for (const r of store.readLines<OrderRecord>('orders.jsonl', 4000)) latest.set(r.id, r);
    this.records = [...latest.values()];
    for (const r of this.records) {
      this.counted.set(r.id, r.filled);
      this.told.set(r.id, r.status);
    }
    this.dayStart = store.read('day-start.json', {});
    this.known = store.read('last-prices.json', {});
    this.lossStop = new LossStop({
      config: (id) => this.accounts.get(id)?.config,
      save: (id, lossCount) => {
        this.updateLimits(id, { ...this.find(id).config.limits, lossCount });
        this.hooks.lossCount?.(id, lossCount);
      },
      refresh: (id) => this.refresh(id),
      flatten: (id) => this.flatten(id),
      stopStrategies: (id, why) => this.hooks.stopStrategies?.(id, why),
      notice: (level, title, text) => this.hooks.notice(level, title, text),
    });
  }

  setAccount(config: AccountConfig, secrets: Record<string, string> = {}, route: Route = {}) {
    void this.accounts.get(config.id)?.broker.close();
    const broker = config.env === 'paper' ? new PaperBroker(config, this.markets, this.store, (title, text) => this.hooks.notice('warn', title, `${text} (${config.name})`), (e) => this.hooks.booked?.(config.id, e)) : new ExchangeBroker(config, secrets, this.markets, route);
    this.accounts.set(config.id, { config, broker, refreshed: 0 });
    void this.refresh(config.id);
  }

  async reroute(id: string, route: Route) {
    await this.accounts.get(id)?.broker.reroute?.(route);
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
    this.lossStop.forget(id);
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
    if (market.expiry && market.expiry <= Date.now()) throw new RiskError(`${intent.symbol} has expired.`);
    const special = isWaiting(intent) || intent.stopLoss || intent.takeProfit || intent.timeInForce || intent.expiresAt || intent.icebergAmount || intent.leverage !== undefined || intent.marginMode || intent.hedged || intent.exchangeParams || intent.trailingTriggerPrice;
    if (special) checkShape(intent, await this.markets.support(exchange, intent.symbol), account.config.limits.maxLeverage ?? 3);
    const spec = { id: '', kind: 'book' as const, exchange, symbol: intent.symbol };
    const book: Book = await this.markets.read(spec);
    if (this.markets.age(spec) > 60_000) throw new RiskError(`Prices for ${intent.symbol} are ${Math.round(this.markets.age(spec) / 1000)} s old, so the order was not sent.`);
    const buying = intent.side === 'buy';
    const levels = buying ? book.asks : book.bids;
    const best = levels[0]?.[0];
    if (!best) throw new RiskError(`Nobody is quoting ${intent.symbol} right now.`);
    const mid = book.bids[0] && book.asks[0] ? (book.bids[0][0] + book.asks[0][0]) / 2 : best;
    let estimate = best;
    if (isWaiting(intent)) {
      checkTriggers(intent, mid);
      // It trades later, so it is valued at the price it waits for. With two prices, at the higher one.
      const at = Math.max(intent.triggerPrice ?? 0, intent.stopLossPrice ?? 0, intent.takeProfitPrice ?? 0, intent.trailingTriggerPrice ?? 0) || best;
      estimate = intent.type === 'limit' ? intent.price! : at;
      const nearest = [intent.triggerPrice, intent.stopLossPrice, intent.takeProfitPrice].filter((p): p is number => p !== undefined);
      if (intent.type === 'limit' && nearest.length && nearest.every((p) => (buying ? intent.price! > p * 1.05 : intent.price! < p * 0.95))) throw new RiskError(`Limit price ${intent.price} is more than 5% through the price it waits for (${nearest.join(' or ')}). That looks like a typing mistake.`);
    } else if (intent.type === 'market') {
      const walk = walkBook(levels, intent.amount);
      if (walk.filled < intent.amount * 0.999) throw new RiskError(`The visible book is too thin for a market order of ${intent.amount}. Use a limit order or a smaller size.`);
      estimate = walk.average;
      const slip = Math.abs(estimate / best - 1);
      if (slip > 0.02 && !market.prediction) throw new RiskError(`A market order this size would slip ${(slip * 100).toFixed(1)}% through the book. Use a limit order or a smaller size.`);
    } else {
      estimate = intent.price!;
      const bad = buying ? estimate > best * 1.05 : estimate < best * 0.95;
      if (bad && !market.prediction) throw new RiskError(`Limit price ${estimate} is more than 5% through the market (${best}). That looks like a typing mistake.`);
    }
    // Exits are judged from where the entry is expected to fill, not from today's price.
    const from = intent.triggerPrice === undefined && intent.type === 'market' ? mid : estimate;
    for (const [name, exit, above] of [['stopLoss', intent.stopLoss, !buying], ['takeProfit', intent.takeProfit, buying]] as const) {
      if (exit && (above ? exit.triggerPrice <= from : exit.triggerPrice >= from)) throw new RiskError(`${name} at ${exit.triggerPrice} is on the wrong side of the entry (${from}). For a ${intent.side} it has to be ${above ? 'above' : 'below'}.`);
    }
    const min = market.limits?.amount?.min;
    if (min && intent.amount < min) throw new RiskError(`${intent.symbol} on ${exchange} needs at least ${min}.`);
    const size = intent.amount * (market.contractSize ?? 1);
    let valueUsd: number;
    if (market.option) {
      // A bought option can lose its premium. A sold one can lose like the asset behind it, so it counts at the strike.
      const premium = size * estimate * (await this.markets.usd(exchange, market.settle));
      const held = account.state?.positions.find((p) => p.symbol === intent.symbol)?.amount ?? 0;
      valueUsd = buying || held >= intent.amount * 0.999 ? premium : Math.max(premium, size * market.strike * (await this.markets.usd(exchange, market.quote)));
    } else {
      const unit = await this.markets.usd(exchange, market.contract ? (market.inverse ? 'USD' : market.settle) : market.quote);
      valueUsd = size * (market.inverse ? 1 : estimate) * unit;
    }
    const minCost = market.limits?.cost?.min;
    if (minCost && !market.contract && intent.amount * estimate < minCost) throw new RiskError(`${intent.symbol} on ${exchange} needs an order worth at least ${minCost} ${market.quote}.`);
    const covered = () => {
      const position = account.state?.positions.find((p) => p.symbol === intent.symbol && Math.sign(p.amount) === (buying ? -1 : 1));
      return market.contract
        ? Boolean(position && Math.abs(position.amount) >= intent.amount * 0.999)
        : !buying && !intent.marginMode && (account.state?.balances.find((b) => b.asset === market.base)?.total ?? 0) >= intent.amount * 0.999;
    };
    let reducing = covered();
    if (isExit(intent) && !reducing && !intent.marginMode) {
      await this.refresh(account.config.id); // the entry may have filled a second ago
      reducing = covered();
      if (!reducing) throw new RiskError(`There is no ${intent.symbol} ${market.contract ? 'position' : 'balance'} of ${intent.amount} to ${intent.side} with a stop loss or take profit. For an entry, attach stopLoss and takeProfit to the entry order instead.`);
    }
    return { valueUsd, estimate, reducing };
  }

  private check(account: Account, intent: OrderIntent, priced: Priced, origin: Origin) {
    const halted = this.hooks.settings().halted;
    if (halted && origin.kind !== 'user') throw new RiskError(`Trading is halted (${halted.reason}). Only the user can resume it.`);
    const hit = account.config.limits.lossCount?.hit;
    if (hit && !priced.reducing) throw new RiskError(lossText(hit));
    if (account.config.env !== 'paper' && !account.view) throw new RiskError(`${account.config.name} has not reported a balance yet${account.error ? ` (${account.error})` : ''}, so its limits cannot be checked.`);
    if (origin.closingOnly && !priced.reducing) throw new RiskError(`A hook may only send orders that close or protect something, and there is no ${intent.symbol} for this one.`);
    checkLimits(account.config.limits, { ...priced, symbol: intent.symbol }, this.usage(account));
    // It passes as a way out, so it has to stay one: by the time it fills, the position may be gone.
    if (priced.reducing && intent.symbol.includes(':') && !intent.hedged) intent.reduceOnly = true;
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
    let asked: string[] = [];
    const checkAll = async () => {
      asked = [];
      this.pending = this.pending.filter((p) => !reserved.includes(p));
      reserved.length = 0;
      for (const leg of legs) {
        leg.priced = await this.price(leg.account, leg.intent);
        this.check(leg.account, leg.intent, leg.priced, origin);
        if (!leg.priced.reducing && this.hooks.before) {
          const said = await this.hooks.before({ ...leg.intent, valueUsd: leg.priced.valueUsd, by: origin.kind, source: origin.label });
          if (said.block) throw new RiskError(said.block);
          asked.push(...said.ask);
        }
        const hold = { account: leg.account.config.id, time: Date.now(), usd: leg.priced.reducing ? 0 : leg.priced.valueUsd };
        reserved.push(hold);
        this.pending.push(hold);
      }
    };
    try {
      await checkAll();
      // A person who places an order by hand has already decided.
      const needsClick = origin.kind !== 'user' && (asked.length > 0 || legs.some((l) => l.account.config.limits.mode === 'ask' || (l.account.config.env === 'live' && (Boolean(origin.tainted) || l.intent.exchangeParams !== undefined))));
      if (needsClick) {
        // Do not hold the account while a person decides: their own orders must still get through.
        this.pending = this.pending.filter((p) => !reserved.includes(p));
        release();
        const ok = await this.hooks.approve({
          kind: 'order',
          deskId: origin.deskId,
          title: legs.length === 1 ? `${legs[0].intent.side === 'buy' ? 'Buy' : 'Sell'} ${legs[0].intent.symbol}` : `${legs.length} orders together`,
          why: [...asked, ...intents.map((i) => i.reason)].filter(Boolean).join(' '),
          lines: legs.flatMap((l) => [
            { label: `${l.account.config.name} (${l.account.config.env})`, value: describeOrder(l.intent) },
            { label: 'Value', value: `$${l.priced!.valueUsd.toFixed(2)}, estimated price ${l.priced!.estimate.toPrecision(7)}` },
          ]),
        });
        if (!ok) throw new RiskError('The user did not approve this order.');
        release = await this.lock(ids);
        // The market, the limits or the halt switch may have moved while waiting.
        await checkAll().catch((e) => {
          this.hooks.carriedOut?.(`Approved, but not sent: ${e.message}`);
          throw e;
        });
      }
      const results = await Promise.all(legs.map((leg) => this.send(leg.account, leg.intent, leg.priced!, origin)));
      if (needsClick) this.hooks.carriedOut?.(results.map((r) => `${r.side === 'buy' ? 'Buy' : 'Sell'} ${r.symbol}: ${r.status === 'rejected' ? `refused. ${r.error ?? ''}` : r.status === 'filled' ? `filled ${r.filled}${r.average ? ` at ${r.average}` : ''}` : `${r.status}, ${r.filled} of ${r.amount} filled`}`).join('\n'));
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
    const record: OrderRecord = { ...intent, id: uid('ord'), status: 'open', filled: 0, feeUsd: 0, valueUsd: priced.valueUsd, reducing: priced.reducing, source: origin.label, origin: origin.kind, deskId: origin.deskId, time: Date.now() };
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
    const more = record.filled - (this.counted.get(record.id) ?? 0);
    this.counted.set(record.id, record.filled);
    if (more) this.hooks.guard?.flowed(record.account, record.symbol, record.side === 'buy' ? more : -more);
    const told = this.told.get(record.id);
    this.told.set(record.id, record.status);
    if (!told && record.status !== 'rejected') this.hooks.order?.('order_placed', record);
    if (told !== record.status && record.status !== 'open') this.hooks.order?.(({ filled: 'order_filled', canceled: 'order_canceled', rejected: 'order_rejected' } as const)[record.status], record);
    this.store.append('orders.jsonl', record);
    this.store.append('journal.jsonl', { event: 'result', time: Date.now(), order: record });
    this.hooks.changed('orders');
  }

  async cancel(id: string) {
    const record = this.records.find((r) => r.id === id || r.exchangeId === id);
    if (record) {
      const account = this.find(record.account);
      this.hooks.guard?.canceling(record.exchangeId!);
      await account.broker.cancel(record.exchangeId!, record.symbol, record.kind);
      Object.assign(record, await account.broker.status(record.exchangeId!, record.symbol, record.kind).catch(() => ({ status: 'canceled' as const })));
      this.persist(record);
      void this.refresh(record.account);
      return record;
    }
    for (const account of this.accounts.values()) {
      const open = account.state?.open.find((o) => o.exchangeId === id);
      if (!open) continue;
      this.hooks.guard?.canceling(id);
      await account.broker.cancel(id, open.symbol, open.kind);
      void this.refresh(account.config.id);
      return { ...open, status: 'canceled' };
    }
    throw new Error(`No open order ${id}`);
  }

  /** Cancels what could open new risk. Stops and targets stay, because without them open positions are unprotected. */
  async cancelAll(): Promise<{ canceled: number; kept: number; failed: string[] }> {
    const failed: string[] = [];
    let canceled = 0;
    let kept = 0;
    await Promise.all([...this.accounts.values()].map(async (account) => {
      const { id } = account.config;
      await this.refresh(id);
      if (account.error) failed.push(`${account.config.name}: ${account.error}`);
      const done = await this.cancelOpen(account, (o) => !o.protective);
      canceled += done.canceled;
      kept += done.kept;
      failed.push(...done.failed);
      await this.refresh(id);
    }));
    return { canceled, kept, failed };
  }

  /** Every open order that is known, also those the exchange does not list but that were sent from here. */
  private openOf(account: Account) {
    const { id } = account.config;
    const open = account.state?.open ?? [];
    return [...open, ...this.records.filter((r) => r.account === id && r.status === 'open' && r.exchangeId && !open.some((o) => o.exchangeId === r.exchangeId))
      .map((r) => ({ exchangeId: r.exchangeId!, symbol: r.symbol, kind: r.kind, protective: isWaiting(r) && (isExit(r) || Boolean(r.reduceOnly) || (r.side === 'sell' && !r.symbol.includes(':') && isTrailing(r) && !r.marginMode)) }))];
  }

  private async cancelOpen(account: Account, which: (o: { symbol: string; protective?: boolean }) => boolean) {
    const all = this.openOf(account);
    const wanted = all.filter(which);
    const failed: string[] = [];
    // All at once: every second a risky order stays open counts. CCXT spaces the requests as the exchange asks.
    await Promise.all(wanted.map(async (o) => {
      try {
        this.hooks.guard?.canceling(o.exchangeId);
        await account.broker.cancel(o.exchangeId, o.symbol, o.kind);
      } catch (e: any) {
        failed.push(`${account.config.name} ${o.symbol} ${o.exchangeId}: ${e.message}`);
      }
    }));
    return { canceled: wanted.length - failed.length, kept: all.length - wanted.length, failed };
  }

  /** For the total-loss stop only: one try at closing all contracts and selling the coins this app bought since the count began. */
  private async flatten(id: string): Promise<string[]> {
    const account = this.find(id);
    const release = await this.lock([id]);
    try {
      const read = async () => {
        await this.refresh(id);
        if (account.error) throw new Error(account.error);
        if (account.state!.positionsFailed) throw new Error('the exchange did not say which positions are open');
        return account.state!;
      };
      let state = await read();
      await this.cancelOpen(account, (o) => !o.protective);
      // Stops stay until their position is gone.
      await Promise.all(state.positions.map((p) => this.leave(account, p.symbol, p.amount, { reduceOnly: p.symbol.includes(':') || undefined, marginMode: p.marginMode === 'isolated' ? 'isolated' : undefined, hedged: p.hedged })));
      state = await read();
      let coins = await this.boughtSince(account);
      await this.cancelOpen(account, (o) => !o.protective || (o.symbol.includes(':') ? !state.positions.some((p) => p.symbol === o.symbol) : coins.some((c) => c.symbol === o.symbol)));
      if (coins.length) {
        await this.refresh(id); // what a stop had locked is free now
        coins = await this.boughtSince(account);
        for (const c of coins) await this.leave(account, c.symbol, c.amount);
      }
      state = await read();
      return [
        ...state.positions.map((p) => `${p.amount} ${p.symbol}`),
        ...(await this.boughtSince(account)).map((c) => `${c.amount} ${c.symbol}`),
        ...this.openOf(account).filter((o) => !o.protective).map((o) => `an order on ${o.symbol}`),
      ];
    } finally {
      release();
    }
  }

  /** Coins bought through this app since the count began that are still there. What the user held before is not touched. */
  private async boughtSince(account: Account) {
    const { id, exchange, limits: { lossCount } } = account.config;
    const net = new Map<string, number>();
    for (const r of this.records) if (r.account === id && r.time >= lossCount!.since && r.filled > 0 && !r.symbol.includes(':')) net.set(r.symbol, (net.get(r.symbol) ?? 0) + (r.side === 'buy' ? r.filled : -r.filled));
    const spare = new Map(account.state!.balances.map((b) => [b.asset, b.total - (lossCount!.held[b.asset] ?? 0)]));
    const found: { symbol: string; amount: number }[] = [];
    for (const [symbol, bought] of net) {
      const market = await this.markets.market(exchange, symbol);
      const amount = Math.min(bought, spare.get(market.base) ?? 0);
      if (!(amount > 0) || amount < (market.limits?.amount?.min ?? 0)) continue;
      const usd = await this.worth(exchange, market.base);
      if (usd && amount * usd < Math.max(1, (market.limits?.cost?.min ?? 0) * 1.05)) continue; // too little for the exchange to take
      spare.set(market.base, spare.get(market.base)! - amount);
      found.push({ symbol, amount });
    }
    return found;
  }

  /** Sends one market order out of something, as large as the exchange and the book take at once. The next try does the rest. */
  private async leave(account: Account, symbol: string, held: number, more: Partial<OrderIntent> = {}) {
    const { id, exchange } = account.config;
    const market = await this.markets.market(exchange, symbol);
    const side = held > 0 ? 'sell' : 'buy';
    const book: Book | undefined = await this.markets.read({ id: '', kind: 'book', exchange, symbol }).catch(() => undefined);
    const levels = (side === 'sell' ? book?.bids : book?.asks) ?? [];
    const size = market.contractSize ?? 1;
    const caps = [levels.reduce((s, l) => s + l[1], 0) * 0.9, market.limits?.market?.max, market.contract ? Number(market.info?.maxMktSz) : 0].filter((c) => c > 0);
    let amount = Math.min(Math.abs(held), ...caps);
    if (amount < (market.limits?.amount?.min ?? 0)) amount = Math.abs(held);
    const estimate = levels[0]?.[0] ?? account.state?.positions.find((p) => p.symbol === symbol)?.mark ?? 0;
    const unit = await this.markets.usd(exchange, market.contract ? (market.inverse ? 'USD' : market.settle) : market.quote).catch(() => 1);
    // Options have no market orders on most exchanges, so the price goes well through the book instead.
    const how: Partial<OrderIntent> = market.option && estimate ? { type: 'limit', price: estimate * (side === 'sell' ? 0.8 : 1.25), timeInForce: 'IOC' } : { type: 'market' };
    const intent = { account: id, symbol, side, amount, ...how, ...more, reason: 'Total-loss stop' } as OrderIntent;
    await this.send(account, intent, { valueUsd: amount * size * (market.inverse ? 1 : estimate) * unit, estimate, reducing: true }, { kind: 'user', label: 'Total-loss stop' });
  }

  /** Dollars for one unit. When nobody quotes it, what it was last worth. Undefined if that was never known. */
  private async worth(exchange: string, asset: string): Promise<number | undefined> {
    const key = `${exchange}|${asset}`;
    try {
      const usd = Markets.isPrediction(exchange) && asset !== 'USDC'
        ? ((await this.markets.read({ id: '', kind: 'book', exchange, symbol: asset })) as Book).bids[0]?.[0]
        : await this.markets.usd(exchange, asset);
      if (usd === undefined) throw new Error('No bids');
      this.known[key] = { usd, time: Date.now() };
      return usd;
    } catch {
      return this.known[key]?.usd;
    }
  }

  private async poll() {
    // Resting orders can fill at any moment, so an account that has some is read more often.
    for (const account of this.accounts.values()) {
      const waiting = account.state?.open.length || (account.config.limits.totalLossUsd && account.state?.positions.length) || this.records.some((r) => r.account === account.config.id && r.status === 'open');
      if (waiting || Date.now() - (account.refreshed ?? 0) > 14_000) await this.refresh(account.config.id);
    }
  }

  async refresh(id: string) {
    const account = this.accounts.get(id);
    if (!account) return;
    try {
      for (const record of this.records.filter((r) => r.account === id && r.status === 'open')) {
        const now = await account.broker.status(record.exchangeId!, record.symbol, record.kind).catch(() => undefined);
        if (now && (now.status !== record.status || now.filled !== record.filled || now.exchangeId !== record.exchangeId || now.kind !== record.kind)) {
          if (now.filled > record.filled) record.filledAt = Date.now();
          const before = { status: record.status, filled: record.filled };
          Object.assign(record, now);
          this.persist(record);
          this.hooks.guard?.order(before, record);
          if (now.status === 'filled') this.hooks.notice('info', 'Order filled', `${record.side} ${record.filled} ${record.symbol} at ${record.average?.toPrecision(7)} on ${account.config.name}`);
        }
      }
      const state = await account.broker.state();
      const { exchange } = account.config;
      const balances = await Promise.all(state.balances.map(async (b) => ({ ...b, usd: ((await this.worth(exchange, b.asset)) ?? 0) * b.total })));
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
        balances: balances.filter((b) => Math.abs(b.usd) > 0.01 || b.asset in { USDT: 1, USDC: 1, USD: 1 }).sort((a, b) => b.usd - a.usd),
        positions: state.positions,
        openOrders: state.open.map((o) => {
          const known = this.records.find((r) => r.exchangeId === o.exchangeId);
          if (known) return { ...known, level: o.level };
          const { protective, ...rest } = o;
          return { ...rest, id: o.exchangeId, account: id, status: 'open' as const, feeUsd: 0, valueUsd: 0, source: protective ? 'exit of another order' : 'outside this app' };
        }),
      };
      if (this.accounts.get(id) === account) {
        this.hooks.guard?.seen(account.view, state);
        const old = Markets.isPrediction(exchange) ? undefined : balances.find((b) => Date.now() - (this.known[`${exchange}|${b.asset}`]?.time ?? Infinity) > 3_600_000 && Math.abs(b.usd) > 1);
        this.lossStop.seen(account.config, { equityUsd, held: Object.fromEntries(balances.map((b) => [b.asset, b.total])), problem: state.positionsFailed ? 'the exchange did not say which positions are open' : old && `there is no current price for ${old.asset}` });
      }
      if (Date.now() - this.knownSaved > 60_000) {
        this.knownSaved = Date.now();
        this.store.write('last-prices.json', this.known);
      }
    } catch (e: any) {
      account.error = `${e.constructor?.name ?? 'Error'}: ${String(e.message).slice(0, 300)}`;
      // OKX keeps its regions apart, so a good key looks missing when it is used on the wrong one.
      if (account.config.exchange === 'okx' && account.error.includes('50119')) account.error = 'OKX does not know this key. If the account is from Europe, add it as "myokx" instead. If it is from the US, add it as "okxus".';
    }
    if (account.error && this.accounts.get(id) === account) {
      this.hooks.guard?.failed(account.config, account.error);
      this.lossStop.failed(account.config, account.error);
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
    this.lossStop.end();
    await Promise.allSettled([...this.accounts.values()].map((a) => a.broker.close()));
  }
}
