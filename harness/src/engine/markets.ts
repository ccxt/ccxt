import ccxt from 'ccxt';
import type { InputSpec, OrderSupport } from '../shared/types';
import type { Route } from './proxy';

const lib = ccxt as any;
const STABLE = new Set(['USD', 'USDT', 'USDC', 'DAI', 'FDUSD', 'TUSD', 'PYUSD', 'USDE', 'USDG', 'PUSD', 'BUSD']);
const IDLE_MS = 90_000;

export type Book = { bids: [number, number][]; asks: [number, number][]; time: number; exchangeTime?: number; seq?: number };
export type PublicTrade = { id?: string; time?: number; price: number; amount: number; side?: string };
/** What a stream can carry. Strategies read the kinds in InputSpec; "trades" is for recording. */
export type FeedSpec = Omit<InputSpec, 'kind'> & { kind: InputSpec['kind'] | 'trades' };
export type Ticker = { last: number; bid?: number; ask?: number; high?: number; low?: number; changePct?: number; volumeUsd?: number; time: number };
export type Candle = [number, number, number, number, number, number];

interface Stream {
  key: string;
  spec: FeedSpec;
  value?: any;
  updated: number;
  lastRead: number;
  error?: string;
  stopped: boolean;
  listeners: Set<(value: any) => void>;
  /** Told each time the feed fails, because a silent feed and a quiet market look the same. */
  downs: Set<(why: string) => void>;
}

export const topicOf = (s: { kind: string; exchange: string; symbol: string; timeframe?: string }) =>
  [s.kind, s.exchange, s.symbol, ...(s.kind === 'candles' ? [s.timeframe ?? '1m'] : [])].join('|');

export const parseTopic = (topic: string): InputSpec => {
  const [kind, exchange, symbol, timeframe] = topic.split('|');
  return { id: topic, kind: kind as any, exchange, symbol, timeframe };
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One public, keyless connection per exchange, shared by the interface, the strategies and the AI.
 * A stream opens when something first reads it and closes after nobody has read it for a while.
 */
export class Markets {
  private exchanges = new Map<string, Promise<any>>();
  private clients = new Set<any>();
  private streams = new Map<string, Stream>();
  private funding = new Map<string, { time: number; value: any }>();
  private rates = new Map<string, { time: number; value: number }>();
  private sweeper = setInterval(() => this.sweep(), 15_000);

  constructor(private route: () => Route = () => ({})) {}

  /**
   * CCXT keeps prediction markets in their own namespace, and some names exist in both. For binance and hyperliquid
   * the plain name means the exchange, and "-prediction" is added for the other one.
   */
  static isPrediction(id: string) {
    return id.endsWith('-prediction') || (Boolean(lib.prediction?.[id]) && id !== 'binance' && id !== 'hyperliquid');
  }

  private static find(id: string) {
    const Class = Markets.isPrediction(id) ? lib.prediction?.[id.replace(/-prediction$/, '')] : lib.exchanges.includes(id) ? (lib.pro?.[id] ?? lib[id]) : undefined;
    return typeof Class === 'function' ? Class : undefined;
  }

  static exists(id: string) {
    return Boolean(Markets.find(id));
  }

  static create(id: string, config: Record<string, unknown> = {}) {
    const Class = Markets.find(id);
    if (!Class) throw new Error(`Unknown exchange "${id}"`);
    const ex = new Class({ enableRateLimit: true, timeout: 20_000, ...config });
    // Interactive Brokers is reached through its own gateway program on this computer.
    if (id === 'interactivebrokers') ex.httpsProxy = ex.wssProxy = undefined;
    return ex;
  }

  static ids() {
    const prediction = (lib.prediction?.exchanges ?? []) as string[];
    return { crypto: (lib.exchanges as string[]).filter((e) => !Markets.isPrediction(e)), prediction: prediction.map((e) => (Markets.isPrediction(e) ? e : `${e}-prediction`)) };
  }

  static credentials(id: string) {
    const ex = Markets.create(id);
    const fields = Object.entries(ex.requiredCredentials).filter(([, needed]) => needed).map(([name]) => name);
    return { fields, sandbox: Boolean(ex.urls?.test), demo: typeof ex.enableDemoTrading === 'function' && Boolean(ex.urls?.demo) };
  }

  exchange(id: string): Promise<any> {
    let entry = this.exchanges.get(id);
    if (!entry) {
      entry = (async () => {
        const ex = Markets.create(id, this.route());
        this.clients.add(ex);
        try {
          if (!Markets.isPrediction(id)) await ex.loadMarkets();
        } catch (e) {
          this.clients.delete(ex);
          throw e;
        }
        return ex;
      })();
      this.exchanges.set(id, entry);
      entry.catch(() => this.exchanges.delete(id));
    }
    return entry;
  }

  /** Move everything to the proxy that is chosen now. Open streams drop and come back through it. */
  async reroute() {
    const route = this.route();
    await Promise.allSettled([...this.clients].map((ex) => rerouted(ex, route)));
  }

  async market(exchange: string, symbol: string) {
    const ex = await this.exchange(exchange);
    if (Markets.isPrediction(exchange)) {
      return { symbol, base: symbol, quote: 'USDC', spot: true, swap: false, type: 'prediction', contractSize: 1, taker: 0, maker: 0, limits: { amount: { min: 0 } }, prediction: true };
    }
    const market = ex.markets[symbol];
    if (!market) throw new Error(`${exchange} has no market "${symbol}". Use market_search to find the exact symbol.`);
    return market;
  }

  /** Which order types a market takes, from CCXT's own description of the exchange. */
  async support(exchange: string, symbol: string): Promise<OrderSupport> {
    const m = await this.market(exchange, symbol);
    const none = { trigger: false, stopLoss: false, takeProfit: false, both: false, attached: false, trailing: false, iceberg: false, timeInForce: [], leverage: false, marginMode: false };
    if (m.prediction) return { ...none, market: 'prediction', known: true };
    const ex = await this.exchange(exchange);
    const f = ex.featureValue(symbol, 'createOrder');
    const facts = { market: m.type, contractSize: m.contractSize, settle: m.settle, inverse: m.inverse, expiry: m.expiry, strike: m.strike, optionType: m.optionType, minAmount: m.limits?.amount?.min, maxLeverage: maxLeverage(exchange, m), funding: perpetual(m) || undefined } as const;
    const derivative = m.type === 'swap' || m.type === 'future';
    const leverage = derivative && Boolean(ex.has.setLeverage);
    // Only OKX is known to take both exits in one order. Others would drop one of them without a word.
    const both = /okx/.test(exchange);
    if (!f) return { ...facts, known: false, trigger: true, stopLoss: true, takeProfit: true, both, attached: true, trailing: true, iceberg: true, timeInForce: ['IOC', 'FOK', 'GTD'], leverage, marginMode: true };
    const tif = Object.entries(f.timeInForce ?? {}).filter(([k, v]) => v && k !== 'PO' && k !== 'GTC').map(([k]) => k);
    return {
      ...facts, known: true, trigger: Boolean(f.triggerPrice), stopLoss: Boolean(f.stopLossPrice), takeProfit: Boolean(f.takeProfitPrice), both, attached: Boolean(f.attachedStopLossTakeProfit),
      trailing: Boolean(f.trailing), iceberg: Boolean(f.iceberg || f.icebergAmount), timeInForce: tif, leverage, marginMode: derivative || Boolean(f.marginMode),
    };
  }

  /** Latest value of a live feed. Waits for the first update. */
  async read(spec: InputSpec): Promise<any> {
    const stream = this.open(spec);
    stream.lastRead = Date.now();
    const deadline = Date.now() + 25_000;
    while (stream.value === undefined) {
      if (stream.error && Date.now() > deadline - 15_000) throw new Error(stream.error);
      if (Date.now() > deadline) throw new Error(stream.error ?? `No ${spec.kind} from ${spec.exchange} for ${spec.symbol} within 25 s`);
      await wait(50);
    }
    if (spec.kind === 'candles' && spec.limit) return stream.value.slice(-spec.limit);
    return stream.value;
  }

  /** Age matters more than presence: a frozen feed must not look like a quiet market. */
  age(spec: InputSpec) {
    const stream = this.streams.get(topicOf(spec));
    return stream?.updated ? Date.now() - stream.updated : Infinity;
  }

  listen(spec: FeedSpec, listener: (value: any) => void, down?: (why: string) => void) {
    const stream = this.open(spec);
    stream.listeners.add(listener);
    if (down) stream.downs.add(down);
    if (stream.value !== undefined) listener(stream.value);
    return () => {
      stream.listeners.delete(listener);
      if (down) stream.downs.delete(down);
      stream.lastRead = Date.now();
    };
  }

  private open(spec: FeedSpec): Stream {
    const key = topicOf(spec);
    let stream = this.streams.get(key);
    if (!stream) {
      stream = { key, spec, updated: 0, lastRead: Date.now(), stopped: false, listeners: new Set(), downs: new Set() };
      this.streams.set(key, stream);
      void this.run(stream);
    }
    return stream;
  }

  private emit(stream: Stream, value: any) {
    stream.value = value;
    stream.updated = Date.now();
    stream.error = undefined;
    for (const listener of stream.listeners) listener(value);
  }

  private async run(stream: Stream) {
    const { kind, symbol, exchange } = stream.spec;
    const timeframe = stream.spec.timeframe ?? '1m';
    let failures = 0;
    let failedAt = 0;
    while (!stream.stopped) {
      try {
        const ex = await this.exchange(exchange);
        if (!Markets.isPrediction(exchange)) await this.market(exchange, symbol);
        if (kind === 'candles' && !stream.value) {
          this.emit(stream, (await ex.fetchOHLCV(symbol, timeframe, undefined, 500)).map((c: any[]) => c.slice(0, 6)));
        }
        if (failures >= 3 && Date.now() - failedAt > 60_000) failures = 0; // polling works again, so try the socket again
        const live = failures < 3 && !Markets.isPrediction(exchange); // after repeated socket failures, poll instead
        if (kind === 'book') {
          const book = live && ex.has.watchOrderBook ? await ex.watchOrderBook(symbol) : await this.poll(() => ex.fetchOrderBook(symbol, undefined), stream, 1500);
          this.emit(stream, toBook(book));
        } else if (kind === 'ticker') {
          const ticker = live && ex.has.watchTicker ? await ex.watchTicker(symbol) : await this.poll(() => ex.fetchTicker(symbol), stream, 3000);
          this.emit(stream, toTicker(ticker));
        } else if (kind === 'candles') {
          const rows = live && ex.has.watchOHLCV
            ? await ex.watchOHLCV(symbol, timeframe)
            : await this.poll(() => ex.fetchOHLCV(symbol, timeframe, undefined, 5), stream, 5000);
          this.emit(stream, mergeCandles(stream.value ?? [], rows));
        } else if (kind === 'trades') {
          const list = live && ex.has.watchTrades ? await ex.watchTrades(symbol) : await this.poll(() => ex.fetchTrades(symbol), stream, 3000);
          this.emit(stream, list.map((t: any): PublicTrade => ({ id: t.id, time: t.timestamp, price: t.price, amount: t.amount, side: t.side })));
        } else {
          this.emit(stream, await this.fundingRate(exchange, symbol));
          await wait(30_000);
        }
        if (failures < 3) failures = 0;
      } catch (e: any) {
        if (stream.stopped) return;
        failures++;
        failedAt = Date.now();
        stream.error = `${e.constructor?.name ?? 'Error'}: ${String(e.message).slice(0, 300)}`;
        for (const down of stream.downs) down(stream.error);
        await wait(Math.min(30_000, 500 * 2 ** Math.min(failures, 6)));
      }
    }
  }

  private async poll(fetch: () => Promise<any>, stream: Stream, every: number) {
    if (stream.updated) await wait(every);
    return fetch();
  }

  private sweep() {
    for (const stream of this.streams.values()) {
      if (stream.listeners.size || Date.now() - stream.lastRead < IDLE_MS) continue;
      stream.stopped = true;
      this.streams.delete(stream.key);
      void this.exchange(stream.spec.exchange).then((ex) => {
        const { kind, symbol, timeframe } = stream.spec;
        const method = { book: 'unWatchOrderBook', ticker: 'unWatchTicker', candles: 'unWatchOHLCV', trades: 'unWatchTrades', funding: '' }[kind];
        if (method && ex.has[method]) return ex[method](symbol, ...(kind === 'candles' ? [timeframe ?? '1m'] : []));
      }).catch(() => {});
    }
  }

  async fundingRate(exchange: string, symbol: string) {
    const key = `${exchange}|${symbol}`;
    const cached = this.funding.get(key);
    if (cached && Date.now() - cached.time < 60_000) return cached.value;
    const ex = await this.exchange(exchange);
    const f = await ex.fetchFundingRate(symbol);
    const next = f.fundingTimestamp ?? f.nextFundingTimestamp;
    const hours = f.interval ? parseFloat(f.interval) : 8;
    const value = { rate: f.fundingRate, hours, annualPct: f.fundingRate * (24 / hours) * 365 * 100, next, mark: f.markPrice, time: Date.now() };
    this.funding.set(key, { time: Date.now(), value });
    return value;
  }

  async tickers(exchange: string, symbols?: string[]) {
    const ex = await this.exchange(exchange);
    const raw = ex.has.fetchTickers ? await ex.fetchTickers(symbols) : Object.fromEntries(await Promise.all((symbols ?? []).map(async (s) => [s, await ex.fetchTicker(s)])));
    return raw as Record<string, any>;
  }

  /** Value of one unit of an asset in dollars. Fails rather than guessing, because limits depend on it. */
  async usd(exchange: string, asset: string): Promise<number> {
    if (STABLE.has(asset)) return 1;
    const key = `${exchange}|${asset}`;
    const cached = this.rates.get(key);
    if (cached && Date.now() - cached.time < 30_000) return cached.value;
    for (const venue of [exchange, 'okx', 'kraken']) {
      try {
        const ex = await this.exchange(venue);
        for (const quote of ['USDT', 'USD', 'USDC']) {
          if (!ex.markets?.[`${asset}/${quote}`]) continue;
          const t = await ex.fetchTicker(`${asset}/${quote}`);
          const value = t.last ?? t.close ?? t.bid;
          if (value > 0) {
            this.rates.set(key, { time: Date.now(), value });
            return value;
          }
        }
      } catch {
        // try the next venue
      }
    }
    throw new Error(`Cannot value ${asset} in dollars`);
  }

  private pastRates = new Map<string, number>();
  /** What one unit of an asset was worth at a moment, to the hour. */
  async usdAt(exchange: string, asset: string, time: number): Promise<number> {
    if (STABLE.has(asset)) return 1;
    if (Date.now() - time < 60 * 60_000) return this.usd(exchange, asset);
    const hour = Math.floor(time / 3_600_000) * 3_600_000;
    const known = () => this.pastRates.get(`${asset}|${hour}`);
    if (known()) return known()!;
    for (const venue of [exchange, 'okx', 'kraken']) {
      try {
        const ex = await this.exchange(venue);
        for (const quote of ['USDT', 'USD', 'USDC']) {
          if (!ex.markets?.[`${asset}/${quote}`]) continue;
          // One request brings the hours after it too, which the next trades will need.
          const rows: Candle[] = await ex.fetchOHLCV(`${asset}/${quote}`, '1h', hour, 100);
          for (const r of rows) this.pastRates.set(`${asset}|${r[0]}`, r[1]);
          if (known()) return known()!;
        }
      } catch {
        // try the next venue
      }
    }
    return this.usd(exchange, asset);
  }

  async history(exchange: string, symbol: string, timeframe: string, from: number, to = Date.now()): Promise<Candle[]> {
    const ex = await this.exchange(exchange);
    await this.market(exchange, symbol);
    const step = ex.parseTimeframe(timeframe) * 1000;
    const all = new Map<number, Candle>();
    let since = from;
    for (let page = 0; page < 200 && since < to; page++) {
      const rows: Candle[] = await ex.fetchOHLCV(symbol, timeframe, since, 300);
      const fresh = rows.filter((r) => r[0] >= since && r[0] <= to);
      if (!fresh.length) break;
      for (const r of fresh) all.set(r[0], r.slice(0, 6) as Candle);
      since = fresh[fresh.length - 1][0] + step;
    }
    // The last candle is still forming. A backtest must not see it.
    return [...all.values()].sort((a, b) => a[0] - b[0]).filter((r) => r[0] + step <= Date.now());
  }

  /** Candles from before the ones on a chart, for scrolling back. */
  async older(exchange: string, symbol: string, timeframe: string, before: number): Promise<Candle[]> {
    const ex = await this.exchange(exchange);
    const step = ex.parseTimeframe(timeframe) * 1000;
    const rows: Candle[] = await ex.fetchOHLCV(symbol, timeframe, before - 300 * step, 300);
    return rows.filter((r) => r[0] < before).map((r) => r.slice(0, 6) as Candle);
  }

  async timeframes(exchange: string): Promise<string[]> {
    return Object.keys((await this.exchange(exchange)).timeframes ?? {});
  }

  async close() {
    clearInterval(this.sweeper);
    for (const s of this.streams.values()) s.stopped = true;
    await Promise.allSettled([...this.exchanges.values()].map(async (p) => (await p).close?.()));
  }
}

/** Pays funding and is meant to be held. OKX Europe's X-Perps are listed as futures that end in five years. */
export const perpetual = (m: any) => Boolean(m?.swap || m?.info?.ruleType === 'xperp');

/** OKX lists 50x on some X-Perps, but gives private customers in Europe up to 10x (okx.com/en-eu/x-perps, December 2026). */
const maxLeverage = (exchange: string, m: any): number | undefined => (exchange === 'myokx' && m.contract && !m.option ? Math.min(10, m.limits?.leverage?.max ?? 10) : m.limits?.leverage?.max);

export async function rerouted(ex: any, route: Route) {
  if (ex.id !== 'interactivebrokers') Object.assign(ex, { httpsProxy: route.httpsProxy, wssProxy: route.wssProxy });
  await ex.close?.();
}

const toBook = (b: any): Book => ({
  bids: b.bids.slice(0, 50).map((l: any) => [l[0], l[1]]),
  asks: b.asks.slice(0, 50).map((l: any) => [l[0], l[1]]),
  time: b.timestamp ?? Date.now(),
  exchangeTime: b.timestamp,
  seq: b.nonce,
});

const toTicker = (t: any): Ticker => ({
  last: t.last ?? t.close ?? t.bid,
  bid: t.bid,
  ask: t.ask,
  high: t.high,
  low: t.low,
  changePct: t.percentage,
  volumeUsd: t.quoteVolume,
  time: t.timestamp ?? Date.now(),
});

function mergeCandles(old: Candle[], rows: any[]): Candle[] {
  const merged = new Map(old.map((c) => [c[0], c]));
  for (const r of rows) merged.set(r[0], r.slice(0, 6) as Candle);
  return [...merged.values()].sort((a, b) => a[0] - b[0]).slice(-1000);
}

/** One request and one live price through a proxy, for the test button. */
export async function tryExchange(exchange: string, route: Route): Promise<{ exchange: string; ms?: number; live?: boolean; error?: string }> {
  const ex = Markets.create(exchange, route);
  const started = Date.now();
  try {
    await ex.loadMarkets();
    const ms = Date.now() - started;
    const symbol = ['BTC/USDT', 'BTC/USDC', 'BTC/USD', 'BTC/EUR', 'BTC/USDC:USDC'].find((s) => ex.markets[s]) ?? ex.symbols[0];
    if (!ex.has.watchTicker) return { exchange, ms };
    const live = await Promise.race([ex.watchTicker(symbol).then(() => true, () => false), wait(12_000).then(() => false)]);
    return { exchange, ms, live };
  } catch (e: any) {
    return { exchange, error: `${e.constructor?.name ?? 'Error'}: ${String(e.message).slice(0, 300)}` };
  } finally {
    await ex.close?.().catch(() => {});
  }
}
