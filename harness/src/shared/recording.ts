/**
 * The recording format, version 1. docs/recording-format.md describes it for other programs.
 * One gzip file of JSON lines per market and UTC hour, rows in the order they arrived.
 */
export type Level = [price: number, amount: number];
export type Row =
  /** Whole book, best first. Replaces everything known before. */
  | ['s', t: number, exchangeTime: number | null, seq: number | null, bids: Level[], asks: Level[]]
  /** Changed levels. Amount 0 removes a level. */
  | ['d', t: number, exchangeTime: number | null, seq: number | null, bids: Level[], asks: Level[]]
  /** A public trade. Side is the taker's: b bought, s sold. */
  | ['t', t: number, exchangeTime: number | null, id: string | null, price: number, amount: number, side: 'b' | 's' | null]
  /** Funding of a perpetual: rate for the current period, when it is paid, the mark price, and the length of a period in hours. */
  | ['f', t: number, exchangeTime: number | null, rate: number, next: number | null, mark: number | null, hours: number | null]
  /** From here the market is unknown until the next "s". */
  | ['g', t: number, reason: string]
  /** Nothing changed, and the feed is alive. */
  | ['h', t: number];

export interface RecordingHeader {
  format: 'ccxt-recording';
  version: 1;
  exchange: string;
  symbol: string;
  hour: string;
  depth: number;
  channels: string[];
  market: { type: string; base: string; quote: string; settle?: string; contract: boolean; inverse: boolean; contractSize: number; taker?: number; maker?: number };
  source: string;
}

export interface RecordingView {
  exchange: string;
  symbol: string;
  on: boolean;
  status: 'recording' | 'waiting' | 'stopped';
  problem?: string;
  from?: number;
  to?: number;
  bytes: number;
  hours: number;
  gaps: number;
}

export const HOUR = 3_600_000;
/** A live file has a row at least every minute, so a longer silence means nobody was recording. */
export const BEAT_MS = 60_000;
export const SILENCE_MS = 90_000;

export const hourName = (t: number) => new Date(t).toISOString().slice(0, 13);
export const hourStart = (name: string) => Date.parse(`${name.slice(0, 13)}:00:00Z`);
/** Reversible, and safe as a folder name on every system. */
export const folderOf = (symbol: string) => encodeURIComponent(symbol).replace(/\*/g, '%2A');

const better = (side: 'bids' | 'asks', a: number, b: number) => (side === 'bids' ? a > b : a < b);

export function diff(old: Level[], next: Level[]): Level[] {
  const before = new Map(old);
  const out: Level[] = [];
  for (const [p, a] of next) {
    if (before.get(p) !== a) out.push([p, a]);
    before.delete(p);
  }
  for (const p of before.keys()) out.push([p, 0]);
  return out;
}

/** Apply changed levels to a sorted side, in place. */
export function patch(side: 'bids' | 'asks', levels: Level[], changes: Level[]) {
  for (const [p, a] of changes) {
    let i = 0;
    while (i < levels.length && better(side, levels[i][0], p)) i++;
    const same = levels[i]?.[0] === p;
    if (a === 0) {
      if (same) levels.splice(i, 1);
    } else if (same) levels[i] = [p, a];
    else levels.splice(i, 0, [p, a]);
  }
}
