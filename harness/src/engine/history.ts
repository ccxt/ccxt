import ccxt from 'ccxt';
import type { Past, PastTrade } from './brokers';
import { Markets, perpetual } from './markets';

const DAY = 86_400_000;
/** Requests for one reading. CCXT spaces them, so this is a few minutes at most. */
const MOST = 400;

interface Budget { left: number; short: boolean }

/**
 * Reads all rows between two moments, whatever end of the range an exchange starts its pages from. A full page leaves
 * a gap on one side, and only that gap is asked for again.
 */
export async function sweep<T>(fetch: (from: number, to: number) => Promise<T[]>, key: (r: T) => string, time: (r: T) => number, range: { from: number; to: number; window?: number; page: number }, budget: Budget): Promise<T[]> {
  const seen = new Map<string, T>();
  const read = async (from: number, to: number): Promise<void> => {
    if (budget.left-- <= 0) return void (budget.short = true);
    const rows = await fetch(from, to);
    const fresh = rows.filter((r) => !seen.has(key(r)));
    for (const r of fresh) seen.set(key(r), r);
    if (rows.length < range.page * 0.95) return;
    if (!fresh.length) return void (budget.short = true); // it ignores the range, or one moment fills a page
    const times = rows.map(time);
    const [low, high] = [Math.min(...times), Math.max(...times)];
    if (high < to) await read(high, to);
    if (low > from) await read(from, low);
  };
  for (let from = range.from; from < range.to; from += range.window ?? Infinity) await read(from, Math.min(range.to, from + (range.window ?? Infinity)));
  return [...seen.values()].filter((r) => time(r) >= range.from);
}

interface Job { family?: string; symbol?: string; params: Record<string, unknown>; page: number; window?: number; back?: number; newest?: boolean }

const about = (e: any) => String(e.message).replace(/\s+/g, ' ').slice(0, 120);

export async function readPast(ex: any, exchange: string, since: number, symbols: string[], assets: string[]): Promise<Past> {
  const missing: string[] = [];
  if (!ex.has.fetchMyTrades) return { trades: [], funding: [], missing: ['This exchange does not list past trades, so only orders sent from this app are included.'] };
  const prediction = Markets.isPrediction(exchange);
  const known = new Set(symbols.filter((s) => prediction || ex.markets?.[s]));
  for (const a of assets) for (const q of ['USDT', 'USDC', 'USD', 'EUR']) if (ex.markets?.[`${a}/${q}`]?.spot) known.add(`${a}/${q}`);
  const f = ex.features ?? {};
  const families: [string, any, Record<string, unknown>, (m: any) => boolean][] = [
    ['spot', f.spot, { type: 'spot' }, (m) => m.spot],
    ['swap', f.swap?.linear, { type: 'swap', subType: 'linear' }, (m) => m.swap && !m.inverse],
    ['inverse swap', f.swap?.inverse, { type: 'swap', subType: 'inverse' }, (m) => m.swap && m.inverse],
    ['futures', f.future?.linear, { type: 'future', subType: 'linear' }, (m) => m.future && !m.inverse],
    ['inverse futures', f.future?.inverse, { type: 'future', subType: 'inverse' }, (m) => m.future && m.inverse],
  ];
  const now = Date.now() + 1000;
  const budget: Budget = { left: MOST, short: false };
  const oneByOne = new Set<string>();
  const failed: string[] = [];
  let answered = false;
  const listOf = (m: (m: any) => boolean) => [...known].filter((s) => m(ex.markets[s]));

  const run = async (job: Job): Promise<any[]> => {
    const from = Math.max(since, job.back ? now - job.back * DAY : 0);
    const fetch = (a: number, b: number) => ex.fetchMyTrades(job.symbol, job.newest ? undefined : Math.floor(a), job.page, { ...job.params, ...(!job.newest && { until: Math.floor(b) }) });
    const key = (t: any) => `${t.symbol ?? t.outcome}|${t.order ?? ''}|${t.id ?? `${t.timestamp}|${t.side}|${t.price}|${t.amount}`}`;
    if (job.newest) {
      budget.left--;
      const rows = await fetch(0, 0);
      if (rows.length >= job.page * 0.95 && Math.min(...rows.map((t: any) => t.timestamp)) > since) budget.short = true;
      answered = true;
      return rows.filter((t: any) => t.timestamp >= since);
    }
    const rows = await sweep<any>(fetch, key, (t) => t.timestamp, { from, to: now, window: job.window, page: job.page }, budget);
    answered = true;
    return rows;
  };

  const readTrades = async () => {
    const rows: any[] = [];
    if (prediction) rows.push(...(await run({ params: {}, page: 100 })));
    else for (const [family, features, params, match] of families) {
      const spec = features?.fetchMyTrades;
      const mine = listOf(match);
      if (!spec && !mine.length) continue;
      const window = spec?.untilDays && spec.untilDays < 1000 ? spec.untilDays * DAY : undefined;
      const base = { family, page: spec?.limit ?? 50, window, back: spec?.daysBack && spec.daysBack < 10_000 ? spec.daysBack : undefined };
      if (base.back && since < now - base.back * DAY && (family === 'spot' || mine.length)) missing.push(`The exchange only lists ${family} trades of the last ${base.back} days.`);
      let each = !spec || spec.symbolRequired;
      if (!each) {
        try {
          rows.push(...(await run({ ...base, params })));
        } catch (e: any) {
          if (e instanceof (ccxt as any).ArgumentsRequired) each = true;
          else if (e instanceof (ccxt as any).NetworkError) throw e;
          else if (mine.length) failed.push(`${family}: ${about(e)}`);
        }
      }
      if (!each) continue;
      oneByOne.add(family);
      for (const symbol of mine) {
        try {
          // Binance reads spot one day at a time, but gives the newest thousand at once.
          rows.push(...(await run({ ...base, symbol, params: {}, newest: family === 'spot' && exchange.startsWith('binance') })));
        } catch (e: any) {
          if (e instanceof (ccxt as any).NetworkError) throw e;
          failed.push(`${symbol}: ${about(e)}`);
        }
      }
    }
    return rows;
  };
  const readPositions = async () => {
    if (prediction || !ex.has.fetchPositions) return {};
    const rows = await ex.fetchPositions().catch(() => undefined);
    if (!rows) return undefined;
    const out: Record<string, number> = {};
    for (const p of rows) if (Number(p.contracts)) out[p.symbol] = (out[p.symbol] ?? 0) + Number(p.contracts) * (p.side === 'short' ? -1 : 1);
    return out;
  };

  // A fill in the middle of reading would make the start of a position look wrong, so it is read again.
  let positions = await readPositions();
  let rows = await readTrades();
  let after = await readPositions();
  if (positions && after && JSON.stringify(positions) !== JSON.stringify(after)) {
    positions = after;
    missing.length = failed.length = 0;
    rows = await readTrades();
    after = await readPositions();
  }
  if (!answered && failed.length) throw new Error(failed[0]);

  const trades = new Map<string, PastTrade>();
  for (const t of rows) {
    const symbol = t.symbol ?? t.outcome;
    // Bybit lists funding among the trades. It is read on its own below.
    if (!symbol || !(t.amount > 0) || !(t.price >= 0) || (t.side !== 'buy' && t.side !== 'sell') || t.info?.execType === 'Funding') continue;
    const m = prediction ? { base: symbol, quote: 'USDC' } : ex.markets?.[symbol];
    if (!m) continue;
    const id = `${symbol}|${t.order ?? ''}|${t.id ?? `${t.timestamp}|${t.side}|${t.price}|${t.amount}`}`;
    trades.set(id, {
      id, order: t.order === undefined ? undefined : String(t.order), time: t.timestamp, symbol, side: t.side, amount: t.amount, price: t.price,
      ...(m.contract ? { contract: true, size: m.contractSize ?? 1, inverse: Boolean(m.inverse && !m.option) } : { base: m.base }), quote: m.contract ? m.settle : m.quote,
      fees: (t.fees?.length ? t.fees : [t.fee]).filter((x: any) => x?.cost).map((x: any) => ({ cost: Number(x.cost), currency: x.currency ?? m.quote })),
    });
  }

  const funding = new Map<string, Past['funding'][number]>();
  const swaps = new Set([...[...trades.values()].map((t) => t.symbol), ...known].filter((s) => perpetual(ex.markets?.[s])));
  if (swaps.size && !ex.has.fetchFundingHistory) missing.push('The exchange does not list funding payments, so they are not included.');
  else if (swaps.size) {
    const read = async (symbol: string | undefined, params: Record<string, unknown>, spec: any) => {
      const page = Math.min(spec?.limit ?? 100, 100);
      const window = spec?.untilDays && spec.untilDays < 1000 ? spec.untilDays * DAY : undefined;
      const list = await sweep<any>((a, b) => ex.fetchFundingHistory(symbol, Math.floor(a), page, { ...params, until: Math.floor(b) }), (x) => `${x.symbol}|${x.id ?? x.timestamp}`, (x) => x.timestamp, { from: Math.max(since, spec?.daysBack ? now - spec.daysBack * DAY : 0), to: now, window, page }, budget);
      for (const x of list) if (x.symbol && Number.isFinite(x.amount)) funding.set(`funding|${x.symbol}|${x.timestamp}|${x.id ?? ''}`, { id: `funding|${x.symbol}|${x.timestamp}|${x.id ?? ''}`, time: x.timestamp, symbol: x.symbol, amount: Number(x.amount), currency: x.code ?? ex.markets[x.symbol]?.settle ?? 'USDT' });
    };
    for (const [, features, params, match] of families.slice(1)) {
      const mine = [...swaps].filter((s) => match(ex.markets[s]));
      if (!mine.length) continue;
      try {
        await read(undefined, params, features?.fetchMyTrades);
      } catch (e: any) {
        if (e instanceof (ccxt as any).NetworkError) throw e;
        for (const s of mine) await read(s, {}, features?.fetchMyTrades).catch((x) => void failed.push(`funding of ${s}: ${about(x)}`));
      }
    }
  }
  if (oneByOne.size) missing.push(`The exchange lists ${[...oneByOne].join(' and ')} trades only market by market. Markets you hold or traded from this app were read; others may be missing.`);
  if (budget.short) missing.push('There are more trades than could be read in one go, so older ones may be missing.');
  if (failed.length) missing.push(`Could not be read: ${failed.slice(0, 3).join('; ')}${failed.length > 3 ? `, and ${failed.length - 3} more` : ''}.`);
  return { trades: [...trades.values()], funding: [...funding.values()], positions: after, missing };
}
