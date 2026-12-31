import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { BEAT_MS, diff, folderOf, HOUR, hourName, hourStart, SILENCE_MS, type Level, type RecordingHeader, type RecordingView, type Row } from '../shared/recording';
import { Markets, perpetual, type Book, type PublicTrade } from './markets';
import type { Store } from './store';

const gunzip = promisify(zlib.gunzip);
const gzip = promisify(zlib.gzip);
/** Rows are kept in memory this long. A crash loses no more than this. */
const FLUSH_MS = 10_000;
/** Book changes closer together than this are written as one. */
const COALESCE_MS = 100;
const MAX_MARKETS = 40;
export const DEFAULT_DEPTH = 20;

/** A file cut short by a crash still gives everything before the cut. */
const unpack = async (file: string) => (await gunzip(await fs.promises.readFile(file), { finishFlush: zlib.constants.Z_SYNC_FLUSH })).toString();

export function* parseRows(text: string): Generator<Row> {
  for (let at = 0; at < text.length; ) {
    const end = text.indexOf('\n', at);
    if (end < 0) return; // half a line, from a crash
    if (text[at] === '[') yield JSON.parse(text.slice(at, end));
    at = end + 1;
  }
}

interface Saved {
  exchange: string;
  symbol: string;
  depth: number;
  on: boolean;
}

interface State {
  recordings: Saved[];
  /** By market: data after this time has never been used to develop a strategy. */
  heldBack: Record<string, number>;
  /** By market: development backtests since the last final test. */
  tries: Record<string, number>;
}

export interface RecorderHooks {
  changed(): void;
  notice(level: 'info' | 'warn' | 'critical', title: string, text: string): void;
  limitBytes(): number;
}

const keyOf = (exchange: string, symbol: string) => `${exchange}|${symbol}`;

/** Writes one market to disk. */
class Tape {
  private lines: string[] = [];
  private hour = '';
  private header?: Omit<RecordingHeader, 'hour'>;
  private book?: { bids: Level[]; asks: Level[] };
  private pending?: { t: number; book: Book };
  private timer?: NodeJS.Timeout;
  private stops: (() => void)[] = [];
  private last = 0;
  private downAt = 0;
  private bookAge = 0;
  private seen = new Set<string>();
  private writing: Promise<void> = Promise.resolve();
  private closed = false;
  problem?: string;
  gaps = 0;

  constructor(readonly spec: Saved, readonly dir: string, private markets: Markets, private wrote: (bytes: number) => void) {}

  async open() {
    const { exchange, symbol, depth } = this.spec;
    const m = await this.markets.market(exchange, symbol);
    const ex = await this.markets.exchange(exchange);
    const trades = Boolean((ex.has?.watchTrades && !Markets.isPrediction(exchange)) || ex.has?.fetchTrades);
    const funding = Boolean(perpetual(m) && ex.has?.fetchFundingRate);
    this.header = {
      format: 'ccxt-recording', version: 1, exchange, symbol, depth, channels: ['book', ...(trades ? ['trades'] : []), ...(funding ? ['funding'] : [])],
      market: { type: m.type ?? 'spot', base: m.base, quote: m.quote, settle: m.settle, contract: Boolean(m.contract), inverse: Boolean(m.inverse), contractSize: m.contractSize ?? 1, taker: m.taker, maker: m.maker },
      source: 'ccxt-harness',
    };
    await fs.promises.mkdir(this.dir, { recursive: true });
    await this.resume();
    if (this.closed) return;
    const base = { id: '', exchange, symbol };
    const began = Date.now();
    this.stops.push(this.markets.listen({ ...base, kind: 'book' }, (b: Book) => this.onBook(b), (why) => this.gap(why)));
    if (trades) this.stops.push(this.markets.listen({ ...base, kind: 'trades' }, (list: PublicTrade[]) => this.onTrades(list, began), (why) => { this.downAt = Date.now(); this.gap(why); }));
    if (funding) this.stops.push(this.markets.listen({ ...base, kind: 'funding' }, (f) => Number.isFinite(f.rate) && this.write(['f', Date.now(), null, f.rate, f.next ?? null, f.mark ?? null, f.hours ?? null])));
  }

  /** Continue this hour's file after a restart, repairing it if the last write was cut short. */
  private async resume() {
    const file = path.join(this.dir, `${hourName(Date.now())}.jsonl.gz`);
    if (!fs.existsSync(file)) return;
    const text = await unpack(file);
    let last = 0;
    for (const row of parseRows(text)) last = row[1];
    const whole = text.slice(0, text.lastIndexOf('\n') + 1);
    await replaceFile(file, await gzip(whole));
    this.hour = whole ? hourName(Date.now()) : '';
    this.last = last;
    if (last) this.push(['g', last, 'recording was off']);
  }

  get recording() {
    return Boolean(this.book) && Date.now() - this.bookAge < SILENCE_MS;
  }

  private onBook(b: Book) {
    const t = Date.now();
    const [bid, ask] = [b.bids[0]?.[0], b.asks[0]?.[0]];
    if (bid !== undefined && ask !== undefined && bid >= ask) return this.gap('crossed book');
    // After the trade feed drops, wait until it is back, or has had time to fail again.
    if (this.downAt && t - this.downAt < 35_000) return;
    this.downAt = 0;
    this.bookAge = t;
    this.pending = { t, book: b };
    this.timer ??= setTimeout(() => this.settle(), COALESCE_MS);
  }

  private settle() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const p = this.pending;
    this.pending = undefined;
    if (!p) return;
    const { depth } = this.spec;
    const next = { bids: p.book.bids.slice(0, depth), asks: p.book.asks.slice(0, depth) };
    const old = this.book;
    const te = p.book.exchangeTime ?? null;
    const seq = p.book.seq ?? null;
    this.problem = undefined;
    if (!old) this.write(['s', p.t, te, seq, next.bids, next.asks]);
    else {
      const [bids, asks] = [diff(old.bids, next.bids), diff(old.asks, next.asks)];
      if (bids.length || asks.length) this.write(['d', p.t, te, seq, bids, asks]);
    }
    this.book = next;
  }

  private onTrades(list: PublicTrade[], began: number) {
    this.downAt = 0;
    this.settle();
    const t = Date.now();
    for (const x of list) {
      // Exchanges send recent trades on connecting. Those happened before we were listening.
      if (!(x.price > 0) || (x.time && x.time < began - 1000) || (x.id && this.seen.has(x.id))) continue;
      if (x.id) this.seen.add(x.id);
      if (this.book) this.write(['t', t, x.time ?? null, x.id ?? null, x.price, x.amount, x.side === 'buy' ? 'b' : x.side === 'sell' ? 's' : null]);
    }
    if (this.seen.size > 5000) this.seen = new Set([...this.seen].slice(-2000));
  }

  gap(why: string, t = Date.now()) {
    this.problem = why.slice(0, 200);
    if (!this.book && !this.pending) return;
    this.settle();
    this.write(['g', Math.max(this.last, t), this.problem]);
    this.book = undefined;
    this.gaps++;
  }

  /** Called every few seconds: starts the file of a new hour and shows that a quiet market is alive. */
  beat() {
    if (!this.book) return;
    if (Date.now() - this.last > BEAT_MS || hourName(Date.now()) !== this.hour) this.write(['h', Date.now()]);
  }

  private write(row: Row) {
    row[1] = Math.max(row[1], this.last); // the computer's clock can step back
    const hour = hourName(row[1]);
    if (hour !== this.hour) {
      if (this.hour) this.finish(this.hour);
      this.hour = hour;
      this.lines.push(JSON.stringify({ ...this.header!, hour }));
      if (this.book && row[0] !== 's') this.push(['s', row[1], null, null, this.book.bids, this.book.asks]);
    }
    this.push(row);
  }

  private push(row: Row) {
    this.last = row[1];
    this.lines.push(JSON.stringify(row));
  }

  flush(hour = this.hour) {
    if (this.lines.length) {
      const text = this.lines.join('\n') + '\n';
      this.lines = [];
      const file = path.join(this.dir, `${hour}.jsonl.gz`);
      this.queue(async () => {
        const data = await gzip(text);
        await fs.promises.appendFile(file, data, { mode: 0o600 });
        this.wrote(data.length);
      });
    }
    return this.writing;
  }

  /** The appended pieces of a finished hour compress much better as one. */
  private finish(hour: string) {
    void this.flush(hour);
    this.queue(async () => {
      const file = path.join(this.dir, `${hour}.jsonl.gz`);
      const before = (await fs.promises.stat(file)).size;
      const data = await gzip(await unpack(file), { level: 9 });
      await replaceFile(file, data);
      this.wrote(data.length - before);
    });
  }

  private queue(work: () => Promise<void>) {
    this.writing = this.writing.then(work).catch((e) => {
      this.problem = `Could not write: ${e.message}`;
    });
  }

  async close(why: string) {
    this.closed = true;
    for (const stop of this.stops) stop();
    this.stops = [];
    this.gap(why);
    this.problem = undefined;
    clearTimeout(this.timer);
    await this.flush();
  }
}

async function replaceFile(file: string, data: Buffer) {
  await fs.promises.writeFile(`${file}.tmp`, data, { mode: 0o600 });
  await fs.promises.rename(`${file}.tmp`, file);
}

/** Records live order books, trades and funding to files, and reads them back. */
export class Recorder {
  readonly state: State;
  private tapes = new Map<string, Tape>();
  private stats = new Map<string, { bytes: number; hours: number; from?: number; to?: number }>();
  private lastBeat = Date.now();
  private lastFlush = Date.now();
  private retry = new Map<string, number>();
  private timer = setInterval(() => this.beat(), 5000);
  private closed = false;

  constructor(private store: Store, private markets: Markets, private hooks: RecorderHooks) {
    this.state = { recordings: [], heldBack: {}, tries: {}, ...store.read<Partial<State>>('recordings.json', {}) };
    for (const s of this.state.recordings) {
      void this.measure(s);
      if (s.on) void this.open(s);
    }
  }

  save() {
    this.store.write('recordings.json', this.state);
    this.hooks.changed();
  }

  private dir(s: { exchange: string; symbol: string }) {
    return this.store.file(path.join('recordings', s.exchange.replace(/[^\w-]/g, ''), folderOf(s.symbol)));
  }

  private find(exchange: string, symbol: string) {
    return this.state.recordings.find((s) => s.exchange === exchange && s.symbol === symbol);
  }

  has(exchange: string, symbol: string) {
    return Boolean(this.stats.get(keyOf(exchange, symbol))?.hours || this.tapes.has(keyOf(exchange, symbol)));
  }

  private files(s: { exchange: string; symbol: string }) {
    const dir = this.dir(s);
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\dT\d\d\.jsonl\.gz$/.test(f)).sort() : [];
  }

  private async measure(s: { exchange: string; symbol: string }) {
    const files = this.files(s);
    const stat = { bytes: files.reduce((n, f) => n + fs.statSync(path.join(this.dir(s), f)).size, 0), hours: files.length } as { bytes: number; hours: number; from?: number; to?: number };
    const edge = async (f: string, first: boolean) => {
      let t: number | undefined;
      for (const row of parseRows(await unpack(path.join(this.dir(s), f)))) {
        if (row[0] !== 'g' || !first) t = row[1];
        if (first && t) break;
      }
      return t;
    };
    if (files.length) [stat.from, stat.to] = await Promise.all([edge(files[0], true), edge(files.at(-1)!, false)]).catch(() => [undefined, undefined]);
    this.stats.set(keyOf(s.exchange, s.symbol), stat);
    this.hooks.changed();
    return stat;
  }

  private async open(s: Saved) {
    const key = keyOf(s.exchange, s.symbol);
    if (this.tapes.has(key) || this.closed) return;
    const tape = new Tape(s, this.dir(s), this.markets, (n) => {
      const stat = this.stats.get(key);
      if (stat) stat.bytes += n;
    });
    this.tapes.set(key, tape);
    try {
      await tape.open();
    } catch (e: any) {
      tape.problem = String(e.message).slice(0, 200);
      this.retry.set(key, Date.now() + 30_000);
      if (this.tapes.get(key) === tape) this.tapes.delete(key);
      throw e;
    } finally {
      this.hooks.changed();
    }
  }

  async start(exchange: string, symbol: string, depth = DEFAULT_DEPTH) {
    await this.markets.market(exchange, symbol); // a wrong symbol should fail here, not later in the background
    if (this.used() >= this.hooks.limitBytes()) throw new Error('Recordings have reached the storage limit. The user can raise it or delete recordings in Settings.');
    let s = this.find(exchange, symbol);
    if (!s?.on && this.state.recordings.filter((x) => x.on).length >= MAX_MARKETS) throw new Error(`Already recording ${MAX_MARKETS} markets`);
    if (!s) this.state.recordings.push((s = { exchange, symbol, depth, on: true }));
    if (!this.tapes.has(keyOf(exchange, symbol))) s.depth = depth;
    s.on = true;
    this.save();
    if (!this.stats.has(keyOf(exchange, symbol))) await this.measure(s);
    await this.open(s);
  }

  async stop(exchange: string, symbol: string, why = 'recording stopped') {
    const s = this.find(exchange, symbol);
    if (!s) throw new Error(`${symbol} on ${exchange} is not being recorded`);
    s.on = false;
    const key = keyOf(exchange, symbol);
    const tape = this.tapes.get(key);
    this.tapes.delete(key);
    await tape?.close(why);
    await this.measure(s);
    this.save();
  }

  /** Only the user can do this. */
  async remove(exchange: string, symbol: string) {
    const s = this.find(exchange, symbol);
    if (!s) return;
    await this.stop(exchange, symbol);
    fs.rmSync(this.dir(s), { recursive: true, force: true });
    this.state.recordings = this.state.recordings.filter((x) => x !== s);
    const key = keyOf(exchange, symbol);
    this.stats.delete(key);
    delete this.state.heldBack[key];
    delete this.state.tries[key];
    this.save();
  }

  used() {
    return [...this.stats.values()].reduce((n, s) => n + s.bytes, 0);
  }

  private beat() {
    const now = Date.now();
    // Timers stop while the computer sleeps, and the feeds may not notice.
    if (now - this.lastBeat > 20_000) for (const t of this.tapes.values()) t.gap('the computer was asleep', this.lastBeat);
    this.lastBeat = now;
    for (const t of this.tapes.values()) t.beat();
    for (const s of this.state.recordings) {
      const key = keyOf(s.exchange, s.symbol);
      if (s.on && !this.tapes.has(key) && now > (this.retry.get(key) ?? 0)) void this.open(s).catch(() => {});
    }
    if (now - this.lastFlush < FLUSH_MS || !this.tapes.size) return;
    this.lastFlush = now;
    for (const [key, tape] of this.tapes) {
      void tape.flush();
      const stat = this.stats.get(key);
      if (stat && tape.recording) {
        stat.from ??= now;
        stat.to = now;
        stat.hours = this.files(tape.spec).length;
      }
    }
    this.hooks.changed();
    if (this.used() >= this.hooks.limitBytes()) {
      const on = this.state.recordings.filter((s) => s.on);
      for (const s of on) void this.stop(s.exchange, s.symbol, 'storage limit reached');
      this.hooks.notice('critical', 'Recording stopped', `Recordings reached your storage limit of ${(this.hooks.limitBytes() / 1e9).toFixed(1)} GB. Nothing was deleted. Raise the limit or delete old recordings in Settings, then start them again.`);
    }
  }

  views(): RecordingView[] {
    return this.state.recordings.map((s) => {
      const key = keyOf(s.exchange, s.symbol);
      const tape = this.tapes.get(key);
      const stat = this.stats.get(key);
      return {
        exchange: s.exchange, symbol: s.symbol, on: s.on, status: !s.on ? 'stopped' : tape?.recording ? 'recording' : 'waiting',
        problem: tape?.problem, from: stat?.from, to: stat?.to, bytes: stat?.bytes ?? 0, hours: stat?.hours ?? 0, gaps: tape?.gaps ?? 0,
      };
    });
  }

  /** First and last moment on disk. Writes what is still in memory first. */
  async span(exchange: string, symbol: string) {
    await this.tapes.get(keyOf(exchange, symbol))?.flush();
    const { from, to } = await this.measure({ exchange, symbol });
    return from !== undefined && to !== undefined ? { from, to } : undefined;
  }

  reader(exchange: string, symbol: string, from: number, to: number) {
    const dir = this.dir({ exchange, symbol });
    const files = this.files({ exchange, symbol }).filter((f) => hourStart(f) + HOUR > from && hourStart(f) <= to);
    return new Reader(files.map((f) => path.join(dir, f)));
  }

  async close() {
    this.closed = true;
    clearInterval(this.timer);
    await Promise.all([...this.tapes.values()].map((t) => t.close('the app was closed')));
    this.tapes.clear();
  }
}

/** Reads files hour by hour. `head` is the next row; `load` must be awaited whenever it is missing. */
export class Reader {
  header?: RecordingHeader;
  head?: Row;
  private rows?: Generator<Row>;
  private last = 0;
  private held?: Row;

  constructor(private files: string[]) {}

  async load() {
    while (!this.head && this.files.length) {
      const text = await unpack(this.files.shift()!);
      this.header = JSON.parse(text.slice(0, text.indexOf('\n')));
      if (this.header?.format !== 'ccxt-recording' || this.header.version !== 1) throw new Error('This recording uses a format this version of the app cannot read');
      this.rows = parseRows(text);
      this.next();
    }
    return this.head;
  }

  next() {
    if (this.held) {
      this.head = this.held;
      this.held = undefined;
      return;
    }
    this.head = this.rows?.next().value ?? undefined;
    if (!this.head) return;
    const t = this.head[1];
    if (this.last && t - this.last > SILENCE_MS && this.head[0] !== 'g') {
      this.held = this.head;
      this.head = ['g', this.last, 'nothing was recorded'];
    }
    this.last = t;
  }
}
