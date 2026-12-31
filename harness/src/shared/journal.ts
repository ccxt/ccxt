// What trading really made: fills, fees and funding turned into results. Pure, so it can be tested without an exchange.

export type Origin = 'user' | 'agent' | 'strategy' | 'outside';

/** One thing that moved money. These lines are what the journal keeps on disk. */
export type JournalEvent = Fill | OrderNote | Funding;

export interface Trade {
  id: string;
  time: number;
  symbol: string;
  side: 'buy' | 'sell';
  /** Coins, or contracts on derivatives. */
  amount: number;
  price: number;
  /** The exchange's id of the order. */
  order?: string;
  /** Set on derivatives. */
  contract?: boolean;
  size?: number;
  inverse?: boolean;
  /** The coin that is bought or sold, on spot. */
  base?: string;
  quote?: string;
  /** Dollars for one unit of the quote (or of the coin a contract settles in), at that moment. */
  unit: number;
  feeUsd: number;
  /** The part of the fee that was taken out of the coins themselves. */
  feeBase?: number;
}
export interface Fill extends Trade { kind: 'fill' }
/** The app's own record of an order. It says who traded and why, and stands in where the exchange lists no fills. */
export interface OrderNote extends Trade { kind: 'order'; origin: Origin; source: string; reason?: string }
export interface Funding { kind: 'funding'; id: string; time: number; symbol: string; usd: number }

export interface JournalAccount {
  id: string;
  name: string;
  /** Positions that were open before the first known fill, signed. What they cost is not known. */
  before?: Record<string, number>;
  events: JournalEvent[];
}

/** From opening something until it is closed again. */
export interface Trip {
  account: string;
  symbol: string;
  side: 'long' | 'short';
  opened: number;
  closed?: number;
  /** The most it was worth, in dollars. */
  sizeUsd: number;
  entry: number;
  exit?: number;
  grossUsd: number;
  feesUsd: number;
  fundingUsd: number;
  netUsd: number;
  origin: Origin;
  source: string;
  reason?: string;
}

/** Money made or paid at one moment. */
interface Flow { time: number; account: string; symbol: string; gross: number; fee: number; funding: number; trip?: Trip; origin: Origin; source: string }

export interface Lot { account: string; asset: string; symbol: string; contract: boolean; amount: number; entry: number }

export interface Ledger {
  flows: Flow[];
  trips: Trip[];
  open: Lot[];
  /** Dollars received for things whose cost is not known, by account and asset. */
  unmatched: { account: string; asset: string; usd: number; time: number }[];
}

const MONEY = new Set(['USD', 'USDT', 'USDC', 'DAI', 'FDUSD', 'TUSD', 'PYUSD', 'USDE', 'USDG', 'PUSD', 'BUSD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF', 'TRY', 'BRL', 'KRW', 'EURC', 'EURI']);
export const isMoney = (asset: string) => MONEY.has(asset);

/** What one trader (you, the AI, a strategy) holds of one thing. */
interface Holding { source: string; symbol: string; contract: boolean; amount: number; entry: number; peak: number; sold: number; got: number; trip?: Trip }

export function readLedger(accounts: JournalAccount[]): Ledger {
  const out: Ledger = { flows: [], trips: [], open: [], unmatched: [] };
  for (const a of accounts) readAccount(a, out);
  out.flows.sort((x, y) => x.time - y.time);
  out.trips.sort((x, y) => (y.closed ?? Infinity) - (x.closed ?? Infinity) || y.opened - x.opened);
  return out;
}

function readAccount(a: JournalAccount, out: Ledger) {
  const notes = new Map<string, OrderNote>();
  for (const e of a.events) if (e.kind === 'order' && e.order) notes.set(e.order, e);
  const listed = new Set(a.events.flatMap((e) => (e.kind === 'fill' && e.order ? [e.order] : [])));
  // Fills the exchange lists win over our own record of the same order.
  const events = a.events.filter((e) => e.kind !== 'order' || (e.amount > 0 && !listed.has(e.order!))).sort((x, y) => x.time - y.time);
  const held = new Map<string, Holding[]>();
  const before = { ...a.before };
  type Who = { origin: Origin; source: string; reason?: string };
  /** A sale first closes what the same trader bought, so that a strategy is judged on its own trades even when you hold the same coin. */
  const trade = (key: string, asset: string, symbol: string, contract: boolean, signed: number, price: number, e: Trade, who: Who, feeUsd: number) => {
    const all = held.get(key) ?? held.set(key, []).get(key)!;
    const sign = Math.sign(signed);
    const whole = Math.abs(signed);
    let left = whole;
    if (contract && before[symbol] && Math.sign(before[symbol]) !== sign) {
      const part = Math.min(left, Math.abs(before[symbol]));
      before[symbol] += sign * part;
      if (Math.abs(before[symbol]) < 1e-12) before[symbol] = 0;
      left -= part;
      out.unmatched.push({ account: a.id, asset, usd: part * e.unit * (e.size ?? 1) * (e.inverse ? 1 / price : price), time: e.time });
    }
    let own = all.find((h) => h.source === who.source);
    const parts: [Holding, number][] = [];
    for (const h of [...(own ? [own] : []), ...all.filter((x) => x !== own)]) {
      const part = h.amount && Math.sign(h.amount) !== sign ? Math.min(left, Math.abs(h.amount)) : 0;
      if (part > 0) parts.push([h, part]);
      left -= part;
    }
    // More was sold than was ever bought here, so it was held or sent in before.
    if (left > 1e-12 && !contract && sign < 0) {
      if (left * price > Math.max(0.01, whole * price * 0.002)) out.unmatched.push({ account: a.id, asset, usd: left * price, time: e.time });
    } else if (left > 1e-12) {
      if (!own) all.push((own = { source: who.source, symbol, contract, amount: 0, entry: 0, peak: 0, sold: 0, got: 0 }));
      const same = parts.find(([h]) => h === own);
      if (same) same[1] += left; else parts.push([own, left]);
    }
    const sum = parts.reduce((n, [, part]) => n + part, 0);
    for (const [h, part] of parts) move(h, sign * part, price, e, who, (feeUsd * part) / sum);
    if (!parts.length && feeUsd) out.flows.push({ time: e.time, account: a.id, symbol: e.symbol, gross: 0, fee: feeUsd, funding: 0, origin: who.origin, source: who.source });
  };
  for (const e of events) {
    if (e.kind === 'funding') {
      const lots = (held.get(`c:${e.symbol}`) ?? []).filter((h) => h.trip && h.amount);
      const total = lots.reduce((n, h) => n + Math.abs(h.amount), 0);
      const last = out.trips.findLast((t) => t.account === a.id && t.symbol === e.symbol && t.closed !== undefined && t.closed >= e.time - 60_000);
      const shares: [Trip | undefined, number][] = lots.length ? lots.map((h) => [h.trip, Math.abs(h.amount) / total]) : [[last, 1]];
      for (const [trip, share] of shares) {
        const usd = e.usd * share;
        if (trip) { trip.fundingUsd += usd; trip.netUsd += usd; }
        out.flows.push({ time: e.time, account: a.id, symbol: e.symbol, gross: 0, fee: 0, funding: usd, trip, origin: trip?.origin ?? 'outside', source: trip?.source ?? 'Outside this app' });
      }
      continue;
    }
    const note = e.kind === 'order' ? e : notes.get(e.order ?? '');
    const who = { origin: note?.origin ?? ('outside' as Origin), source: note?.source ?? 'Outside this app', reason: note?.reason };
    const signed = e.side === 'buy' ? e.amount : -e.amount;
    if (e.contract) trade(`c:${e.symbol}`, e.symbol, e.symbol, true, signed, e.price, e, who, e.feeUsd);
    else {
      const base = e.base ?? e.symbol.split('/')[0];
      if (!isMoney(base)) trade(`s:${base}`, base, e.symbol, false, signed, e.price * e.unit, e, who, e.feeUsd);
      else out.flows.push({ time: e.time, account: a.id, symbol: e.symbol, gross: 0, fee: e.feeUsd, funding: 0, ...who });
      // Paying with a coin, as in ETH/BTC, also sells that coin.
      if (e.quote && !isMoney(e.quote)) trade(`s:${e.quote}`, e.quote, e.symbol, false, -signed * e.price, e.unit, { ...e, feeBase: 0 }, who, 0);
    }
  }
  for (const [key, all] of held) for (const h of all) if (Math.abs(h.amount) > 0) out.open.push({ account: a.id, asset: key.slice(2), symbol: h.symbol, contract: h.contract, amount: h.amount, entry: h.entry });

  /** `price` is in dollars on spot, and in the market's own terms on derivatives. */
  function move(h: Holding, signed: number, price: number, e: Trade, who: Who, feeUsd: number) {
    const sign = Math.sign(signed);
    let left = Math.abs(signed);
    const unit = h.contract ? e.unit * (e.size ?? 1) : 1;
    const worth = (n: number, p: number) => n * unit * (h.contract && e.inverse ? (p ? 1 / p : 0) : p);
    const gain = (n: number, from: number) => (h.contract && e.inverse ? (from && price ? n * unit * (1 / from - 1 / price) : 0) : n * unit * (price - from));
    let gross = 0;
    let trip = h.trip;
    const closing = h.amount && Math.sign(h.amount) !== sign ? Math.min(left, Math.abs(h.amount)) : 0;
    if (closing) {
      gross = gain(closing * Math.sign(h.amount), h.entry);
      h.amount += sign * closing;
      left -= closing;
      if (trip) {
        h.sold += closing;
        h.got += closing * price;
        trip.exit = h.got / h.sold;
        trip.grossUsd += gross;
        trip.netUsd += gross;
      }
    }
    // Fee crumbs that cannot be sold do not keep a trade open.
    if (trip && worth(Math.abs(h.amount), price) <= h.peak * 0.005) {
      trip.closed = e.time;
      h.trip = undefined;
      if (Math.abs(h.amount) < 1e-12) h.amount = 0;
    }
    if (left > 1e-12) {
      const got = left - (sign > 0 ? Math.min(e.feeBase ?? 0, left) : 0);
      const old = Math.abs(h.amount);
      h.entry = !old ? price : h.contract && e.inverse && h.entry && price ? (old + got) / (old / h.entry + got / price) : (old * h.entry + got * price) / (old + got);
      h.amount += sign * got;
      if (!h.trip) {
        h.trip = { account: a.id, symbol: h.symbol = e.symbol, side: sign > 0 ? 'long' : 'short', opened: e.time, sizeUsd: 0, entry: price, grossUsd: 0, feesUsd: 0, fundingUsd: 0, netUsd: 0, ...who };
        h.peak = h.sold = h.got = 0;
        out.trips.push(h.trip);
      }
      h.trip.entry = h.entry;
      h.peak = h.trip.sizeUsd = Math.max(h.peak, worth(Math.abs(h.amount), price));
      // A turn from long to short pays its fee once; it goes to the trade it closed.
      trip ??= h.trip;
    }
    if (trip) { trip.feesUsd += feeUsd; trip.netUsd -= feeUsd; }
    if (gross || feeUsd) out.flows.push({ time: e.time, account: a.id, symbol: e.symbol, gross, fee: feeUsd, funding: 0, trip, origin: trip?.origin ?? who.origin, source: trip?.source ?? who.source });
  }
}

export interface JournalRow { key: string; net: number; fees: number; funding: number; trades: number; wins: number }
export type JournalSplit = 'market' | 'source' | 'account' | 'weekday' | 'hour';

export interface JournalResult {
  from: number;
  to: number;
  /** Money made in the period from what was closed, after fees and funding. */
  netUsd: number;
  grossUsd: number;
  feesUsd: number;
  fundingUsd: number;
  trades: number;
  wins: number;
  avgWinUsd: number;
  avgLossUsd: number;
  /** Running total by day. */
  curve: [number, number][];
  by: Record<JournalSplit, JournalRow[]>;
  trips: Trip[];
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function summarise(ledger: Ledger, from: number, to: number, accountName: (id: string) => string): JournalResult {
  const flows = ledger.flows.filter((f) => f.time >= from && f.time <= to);
  const done = ledger.trips.filter((t) => t.closed !== undefined && t.closed >= from && t.closed <= to);
  const sum = (list: Flow[], f: (x: Flow) => number) => list.reduce((s, x) => s + f(x), 0);
  const net = (x: Flow) => x.gross + x.funding - x.fee;
  const hour = (t: number) => `${String(new Date(t).getHours()).padStart(2, '0')}:00`;
  const keys: Record<JournalSplit, (x: { symbol: string; source: string; account: string; opened: number }) => string> = {
    market: (x) => x.symbol, source: (x) => x.source, account: (x) => accountName(x.account), weekday: (x) => WEEKDAYS[new Date(x.opened).getDay()], hour: (x) => hour(x.opened),
  };
  const split = (kind: JournalSplit) => {
    const rows = new Map<string, JournalRow>();
    const row = (key: string) => rows.get(key) ?? (rows.set(key, { key, net: 0, fees: 0, funding: 0, trades: 0, wins: 0 }), rows.get(key)!);
    for (const f of flows) {
      const r = row(keys[kind]({ symbol: f.trip?.symbol ?? f.symbol, source: f.source, account: f.account, opened: f.trip?.opened ?? f.time }));
      r.net += net(f);
      r.fees += f.fee;
      r.funding += f.funding;
    }
    for (const t of done) {
      const r = row(keys[kind](t));
      r.trades++;
      if (t.netUsd > 0) r.wins++;
    }
    const all = [...rows.values()];
    return kind === 'hour' ? all.sort((x, y) => x.key.localeCompare(y.key)) : kind === 'weekday' ? all.sort((x, y) => (WEEKDAYS.indexOf(x.key) + 6) % 7 - (WEEKDAYS.indexOf(y.key) + 6) % 7) : all.sort((x, y) => y.net - x.net);
  };
  const wins = done.filter((t) => t.netUsd > 0);
  const losses = done.filter((t) => t.netUsd <= 0);
  const days = new Map<number, number>();
  for (const f of flows) {
    const d = new Date(f.time).setHours(0, 0, 0, 0);
    days.set(d, (days.get(d) ?? 0) + net(f));
  }
  let total = 0;
  const curve: [number, number][] = [];
  if (flows.length) {
    const first = new Date(flows[0].time);
    for (const d = new Date(first.setHours(0, 0, 0, 0)); d.getTime() <= to; d.setDate(d.getDate() + 1)) curve.push([d.getTime(), (total += days.get(d.getTime()) ?? 0)]);
  }
  return {
    from, to, netUsd: sum(flows, net), grossUsd: sum(flows, (f) => f.gross), feesUsd: sum(flows, (f) => f.fee), fundingUsd: sum(flows, (f) => f.funding),
    trades: done.length, wins: wins.length,
    avgWinUsd: wins.length ? wins.reduce((s, t) => s + t.netUsd, 0) / wins.length : 0,
    avgLossUsd: losses.length ? losses.reduce((s, t) => s + t.netUsd, 0) / losses.length : 0,
    curve,
    by: { market: split('market'), source: split('source'), account: split('account'), weekday: split('weekday'), hour: split('hour') },
    trips: ledger.trips.filter((t) => t.closed === undefined ? t.opened <= to : t.closed >= from && t.closed <= to),
  };
}

/** What the window and the AI get. */
export interface JournalView extends JournalResult {
  scope: string;
  accounts: { id: string; name: string; env: string; exchange: string; since?: number; synced?: number; busy: boolean; error?: string }[];
  /** Trades that are still open, at the price of now. Not part of netUsd. */
  openUsd: number;
  /** What this result does not contain, in plain words. */
  missing: string[];
}
