import type { NewsItem, Watch, WatchCondition } from '../shared/types';
import { crossed, drawingName, type Drawing } from '../shared/chart';
import type { Markets, Ticker } from './markets';
import { uid, type Store } from './store';

export interface WatchHooks {
  fired(watch: Watch, text: string, external: boolean): void;
  changed(): void;
  drawing(deskId: string, exchange: string, symbol: string, id: string): Drawing | undefined;
  mcpEvents(condition: Extract<WatchCondition, { kind: 'mcp' }>, onEvent: (text: string) => void): Promise<() => void>;
}

/** Scheduled watches read the clock this often. One long timer would stand still while the computer sleeps, and start over with the app. */
const TICK = 10_000;
/** A daily check missed because the computer slept still runs this much later. */
const LATE = 6 * 3_600_000;

const wordMatch = (text: string, words: string[]) =>
  words.find((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(text));

/** Cheap checks that run all the time, so the AI only wakes when there is something to think about. */
export class Watches {
  readonly all: Watch[];
  private stops = new Map<string, () => void>();

  constructor(private store: Store, private markets: Markets, private hooks: WatchHooks) {
    this.all = store.read<Watch[]>('watches.json', []);
    for (const w of this.all) this.arm(w);
  }

  private save() {
    this.store.write('watches.json', this.all);
    this.hooks.changed();
  }

  async add(input: Omit<Watch, 'id'>) {
    const c = input.condition;
    if (c.kind === 'price' || c.kind === 'move') await this.markets.market(c.exchange, c.symbol);
    if (c.kind === 'drawing') {
      const d = this.hooks.drawing(input.deskId, c.exchange, c.symbol, c.drawing);
      if (!d) throw new Error(`There is no drawing "${c.drawing}" on ${c.symbol}, ${c.exchange}`);
      if (d.kind === 'note') throw new Error('A note has no line to cross');
    }
    if (c.kind === 'daily' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)) throw new Error('Daily time must look like 08:30');
    if (this.all.length >= 100) throw new Error('100 watches is the limit. Remove some first.');
    const watch: Watch = { ...input, id: uid('watch') };
    this.all.push(watch);
    this.arm(watch);
    this.save();
    return watch;
  }

  remove(id: string) {
    const i = this.all.findIndex((w) => w.id === id);
    if (i < 0) throw new Error(`No watch ${id}`);
    this.stops.get(id)?.();
    this.stops.delete(id);
    this.all.splice(i, 1);
    this.save();
  }

  private fire(watch: Watch, text: string, external = false) {
    const cooldown = (watch.cooldownMinutes ?? 15) * 60_000;
    const scheduled = watch.condition.kind === 'every' || watch.condition.kind === 'daily';
    if (!scheduled && watch.lastFired && Date.now() - watch.lastFired < cooldown) return;
    watch.lastFired = Date.now();
    this.hooks.fired(watch, text, external);
    if (watch.once) this.remove(watch.id);
    else this.save();
  }

  private arm(watch: Watch) {
    const c = watch.condition;
    const { id } = watch;
    if (c.kind === 'price') {
      let armed = true;
      this.stops.set(id, this.markets.listen({ id: '', kind: 'ticker', exchange: c.exchange, symbol: c.symbol }, (t: Ticker) => {
        if (!t.last) return;
        const hit = c.op === 'above' ? t.last >= c.value : t.last <= c.value;
        // Fire on the crossing, and once at the start if it is already true. Staying past the level is not news.
        if (hit && armed) this.fire(watch, `${c.symbol} on ${c.exchange} is at ${t.last}, ${c.op} ${c.value}`);
        armed = !hit;
      }));
    } else if (c.kind === 'drawing') {
      let before: { time: number; price: number } | undefined;
      let shape = '';
      this.stops.set(id, this.markets.listen({ id: '', kind: 'ticker', exchange: c.exchange, symbol: c.symbol }, (t: Ticker) => {
        if (!t.last) return;
        const d = this.hooks.drawing(watch.deskId, c.exchange, c.symbol, c.drawing);
        const now = { time: Date.now(), price: t.last };
        const same = d && JSON.stringify(d) === shape;
        shape = JSON.stringify(d);
        const was = before;
        before = now;
        // After the user has moved a line, the first price only says which side it is on.
        if (!d || !was || !same) return;
        if (d.kind === 'vertical') {
          if (was.time < d.time! && now.time >= d.time!) this.fire(watch, `The time of your ${drawingName(d)} on ${c.symbol}, ${c.exchange}, has come. The price is ${t.last}`);
          return;
        }
        const hit = crossed(d, was, now);
        if (!hit || (c.direction !== 'any' && (c.direction === 'up') !== hit.up)) return;
        this.fire(watch, `${c.symbol} on ${c.exchange} went ${hit.up ? 'up' : 'down'} through ${['level', 'line'].includes(hit.name) ? '' : `the ${hit.name} of `}the ${drawingName(d)} at ${Number(hit.price.toPrecision(7))}, and is now at ${t.last}`);
      }));
    } else if (c.kind === 'move') {
      const seen: [number, number][] = [];
      this.stops.set(id, this.markets.listen({ id: '', kind: 'ticker', exchange: c.exchange, symbol: c.symbol }, (t: Ticker) => {
        if (!t.last) return;
        const now = Date.now();
        if (!seen.length || now - seen[seen.length - 1][0] > 1000) seen.push([now, t.last]);
        while (seen.length && seen[0][0] < now - c.minutes * 60_000) seen.shift();
        const low = seen.reduce((a, b) => (b[1] < a[1] ? b : a));
        const high = seen.reduce((a, b) => (b[1] > a[1] ? b : a));
        const up = (t.last / low[1] - 1) * 100;
        const down = (t.last / high[1] - 1) * 100;
        const move = up > -down ? up : down;
        if (Math.abs(move) >= c.pct) this.fire(watch, `${c.symbol} on ${c.exchange} moved ${move > 0 ? '+' : ''}${move.toFixed(2)}% within ${c.minutes} min, now ${t.last}`);
      }));
    } else if (c.kind === 'every') {
      const start = Date.now();
      const timer = setInterval(() => {
        if (Date.now() - (watch.lastFired ?? start) >= Math.max(1, c.minutes) * 60_000) this.fire(watch, `Scheduled check, every ${c.minutes} min`);
      }, TICK);
      this.stops.set(id, () => clearInterval(timer));
    } else if (c.kind === 'daily') {
      const start = Date.now();
      const timer = setInterval(() => {
        const at = new Date();
        const [h, m] = c.time.split(':').map(Number);
        at.setHours(h, m, 0, 0);
        const late = Date.now() - at.getTime();
        if (late >= 0 && late < LATE && at.getTime() > (watch.lastFired ?? start)) this.fire(watch, `Daily check at ${c.time}`);
      }, TICK);
      this.stops.set(id, () => clearInterval(timer));
    } else if (c.kind === 'mcp') {
      this.hooks.mcpEvents(c, (text) => this.fire(watch, text, true)).then(
        (stop) => (this.all.includes(watch) ? this.stops.set(id, stop) : stop()),
        (e) => {
          watch.error = String(e.message).slice(0, 300);
          this.hooks.changed();
        },
      );
    }
  }

  /** Nothing is left to cross once a drawing is gone. */
  forget(deskId: string, drawings: string[]) {
    for (const w of this.all.filter((x) => x.deskId === deskId && x.condition.kind === 'drawing' && drawings.includes(x.condition.drawing))) this.remove(w.id);
  }

  onNews(items: NewsItem[]) {
    for (const watch of [...this.all]) {
      if (watch.condition.kind !== 'news') continue;
      for (const n of items) {
        const word = wordMatch(`${n.title} ${n.summary}`, watch.condition.keywords);
        if (!word) continue;
        this.fire(watch, `News matching "${word}": ${n.title} (${n.source}). ${n.summary} ${n.url}`, true);
        break;
      }
    }
  }

  close() {
    for (const stop of this.stops.values()) stop();
  }
}
