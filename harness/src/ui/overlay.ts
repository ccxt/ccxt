import type { AutoscaleInfo, IChartApi, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time } from 'lightweight-charts';
import { drawingLines, trendAt, type Drawing } from '../shared/chart';

export interface Spot { time: number; price: number }
const NEAR = 6;
const HANDLE = 9;

/** Draws levels, lines, zones and plans on a price chart, and knows which one is under the mouse. */
export class Overlay implements ISeriesPrimitive<Time> {
  private chart?: IChartApi;
  private series?: ISeriesApi<SeriesType>;
  private redraw?: () => void;
  private drawings: Drawing[] = [];
  private rows: number[][] = [];
  private step = 60_000;
  /** Prices that should stay in view if they are close enough. */
  private keep: number[] = [];
  selected?: string;
  hovered?: string;
  /** What is being drawn or dragged right now. It replaces a saved drawing with the same id. */
  draft?: Drawing;
  measure?: [Spot, Spot];

  constructor(private color: (tone?: Drawing['tone']) => string, private font: string, private back: string, private say: (price: number) => string) {}

  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart as IChartApi;
    this.series = p.series as ISeriesApi<SeriesType>;
    this.redraw = p.requestUpdate;
  }
  detached() {
    this.redraw = undefined;
  }
  setRows(rows: number[][]) {
    this.rows = rows;
    this.step = rows.length > 1 ? rows[rows.length - 1][0] - rows[rows.length - 2][0] : 60_000;
  }
  set(drawings: Drawing[], orderPrices: number[]) {
    this.drawings = drawings;
    this.keep = [...orderPrices, ...drawings.flatMap((d) => (['level', 'zone', 'plan'].includes(d.kind) ? drawingLines(d, 0).map((l) => l.price) : []))];
    this.update();
  }
  update() {
    this.redraw?.();
  }
  /** Makes room for nearby orders and levels. Far ones stay off screen, or they would flatten the candles. */
  autoscaleInfo(from: number, to: number): AutoscaleInfo | null {
    const seen = this.rows.slice(Math.max(0, Math.floor(from)), Math.max(0, Math.ceil(to)) + 1);
    if (!seen.length) return null;
    const [low, high] = [Math.min(...seen.map((r) => r[3])), Math.max(...seen.map((r) => r[2]))];
    const room = (high - low) * 0.35;
    const near = this.keep.filter((p) => p > low - room && p < high + room);
    return near.length ? { priceRange: { minValue: Math.min(...near), maxValue: Math.max(...near) } } : null;
  }

  // Candles can be missing on quiet markets, so a time is looked up among the candles and only guessed beyond them.
  indexAt(time: number) {
    const { rows, step } = this;
    const last = rows.length - 1;
    if (last < 0) return 0;
    if (time <= rows[0][0]) return (time - rows[0][0]) / step;
    if (time >= rows[last][0]) return last + (time - rows[last][0]) / step;
    let [a, b] = [0, last];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (rows[m][0] <= time) a = m;
      else b = m;
    }
    return a + (time - rows[a][0]) / (rows[b][0] - rows[a][0]);
  }
  timeOf(index: number) {
    const { rows, step } = this;
    const last = rows.length - 1;
    if (index < 0) return rows[0][0] + index * step;
    if (index > last) return rows[last][0] + (index - last) * step;
    return rows[Math.round(index)][0];
  }
  x(time: number) {
    return this.chart!.timeScale().logicalToCoordinate(this.indexAt(time) as any) ?? 0;
  }
  y(price: number) {
    return this.series!.priceToCoordinate(price) as number | null;
  }
  /** Where a point of the screen lies on the market. With the magnet it jumps to the nearest open, high, low or close. */
  spot(x: number, y: number, magnet = false): Spot | undefined {
    const index = this.chart!.timeScale().coordinateToLogical(x);
    const price = this.series!.coordinateToPrice(y);
    if (index === null || price === null || !this.rows.length) return undefined;
    const row = magnet ? this.rows[Math.round(index)] : undefined;
    const near = row?.slice(1, 5).map((p) => ({ p, away: Math.abs((this.y(p) ?? 1e9) - y) })).sort((a, b) => a.away - b.away)[0];
    return { time: this.timeOf(index), price: near && near.away < 14 ? near.p : (price as number) };
  }

  private handles(d: Drawing): { key: string; x: number; y: number }[] {
    const w = this.chart!.timeScale().width();
    const at = (key: string, x: number, price: number) => ({ key, x, y: this.y(price) ?? -99 });
    switch (d.kind) {
      case 'zone': return [at('a', d.time === undefined ? w * 0.3 : this.x(d.time), d.price), at('b', d.time2 === undefined ? w * 0.7 : this.x(d.time2), d.price2!)];
      case 'trend': case 'fib': return [at('a', this.x(d.time!), d.price), at('b', this.x(d.time2!), d.price2!)];
      case 'channel': return [at('a', this.x(d.time!), d.price), at('b', this.x(d.time2!), d.price2!), at('offset', (this.x(d.time!) + this.x(d.time2!)) / 2, trendAt(d, (d.time! + d.time2!) / 2) + d.offset!)];
      case 'plan': { const [l, r] = this.span(d); return [at('a', l, d.price), at('target', (l + r) / 2, d.target!), at('stop', (l + r) / 2, d.stop!)]; }
      default: return [];
    }
  }
  private span(d: Drawing): [number, number] {
    const left = d.time === undefined ? this.chart!.timeScale().width() * 0.6 : this.x(d.time);
    return [left, d.time2 === undefined ? left + 150 : this.x(d.time2)];
  }

  /** The drawing under the mouse, the last one drawn first. Handles count only on the selected one. */
  hit(x: number, y: number): { drawing: Drawing; handle?: string } | undefined {
    const chosen = this.drawings.find((d) => d.id === this.selected);
    const handle = chosen && this.handles(chosen).find((h) => Math.hypot(h.x - x, h.y - y) <= HANDLE);
    if (handle) return { drawing: chosen!, handle: handle.key };
    for (const d of [...this.drawings].reverse()) if (this.touches(d, x, y)) return { drawing: d };
    return undefined;
  }
  private touches(d: Drawing, x: number, y: number) {
    const near = (price: number) => { const at = this.y(price); return at !== null && Math.abs(at - y) <= NEAR; };
    const line = (offset: number) => {
      const [x1, x2, y1, y2] = [this.x(d.time!), this.x(d.time2!), this.y(d.price + offset), this.y(d.price2! + offset)];
      return y1 !== null && y2 !== null && x >= x1 - NEAR && Math.abs(y1 + ((y2 - y1) * (x - x1)) / (x2 - x1 || 1) - y) <= NEAR;
    };
    const left = d.time === undefined ? 0 : this.x(d.time);
    const right = d.time2 === undefined ? Infinity : this.x(d.time2);
    switch (d.kind) {
      case 'level': return x >= left && near(d.price);
      // Only the edges, or a big zone would swallow every click on the chart.
      case 'zone': {
        const [a, b] = [this.y(d.price), this.y(d.price2!)];
        if (a === null || b === null) return false;
        const inside = x >= left - NEAR && x <= right + NEAR && y >= Math.min(a, b) - NEAR && y <= Math.max(a, b) + NEAR;
        return inside && (near(d.price) || near(d.price2!) || (d.time !== undefined && Math.abs(x - left) <= NEAR) || Math.abs(x - right) <= NEAR || (x < left + 90 && Math.abs(y - (a + b) / 2) < 10 && Boolean(d.label)));
      }
      case 'trend': return line(0);
      case 'channel': return line(0) || line(d.offset!);
      case 'fib': return x >= Math.min(left, right) - NEAR && drawingLines(d, 0).some((l) => near(l.price));
      case 'plan': { const [l, r] = this.span(d); return x >= l - NEAR && x <= r + NEAR && [d.price, d.stop!, d.target!].some(near); }
      case 'vertical': return Math.abs(left - x) <= NEAR;
      case 'note': { const at = this.y(d.price); return at !== null && x >= left - 8 && x <= left + 14 + (d.label?.length ?? 0) * 7 && Math.abs(at - y) <= 10; }
    }
  }

  paneViews() {
    const layer = (zOrder: 'bottom' | 'top', draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) => ({
      zOrder: () => zOrder,
      renderer: () => ({ draw: (target: any) => target.useMediaCoordinateSpace(({ context, mediaSize }: any) => { context.save(); draw(context, mediaSize.width, mediaSize.height); context.restore(); }) }),
    });
    return [layer('bottom', (c, w) => this.areas(c, w)), layer('top', (c, w, h) => this.lines(c, w, h))];
  }
  private get all() {
    const { draft, drawings } = this;
    if (!draft) return drawings;
    return drawings.some((d) => d.id === draft.id) ? drawings.map((d) => (d.id === draft.id ? draft : d)) : [...drawings, draft];
  }
  private areas(c: CanvasRenderingContext2D, w: number) {
    const area = (left: number, right: number, p1: number, p2: number, color: string, edges = true) => {
      const [a, b] = [this.y(p1), this.y(p2)];
      if (a === null || b === null) return;
      c.fillStyle = color;
      c.globalAlpha = 0.16;
      c.fillRect(left, Math.min(a, b), right - left, Math.max(2, Math.abs(a - b)));
      c.globalAlpha = 0.6;
      if (edges) for (const y of [a, b]) c.fillRect(left, y, right - left, 1);
      c.globalAlpha = 1;
    };
    for (const d of this.all) {
      if (d.kind === 'zone') area(Math.max(0, d.time === undefined ? 0 : this.x(d.time)), d.time2 === undefined ? w : this.x(d.time2), d.price, d.price2!, this.color(d.tone));
      if (d.kind === 'plan') {
        const [l, r] = this.span(d);
        area(l, r, d.price, d.target!, this.color('up'), false);
        area(l, r, d.price, d.stop!, this.color('down'), false);
      }
      if (d.kind === 'channel') {
        const [x1, x2] = [this.x(d.time!), this.x(d.time2!)];
        const ys = [d.price, d.price2!, d.price2! + d.offset!, d.price + d.offset!].map((p) => this.y(p));
        if (ys.some((y) => y === null)) continue;
        c.globalAlpha = 0.1;
        c.fillStyle = this.color(d.tone);
        c.beginPath(); c.moveTo(x1, ys[0]!); c.lineTo(x2, ys[1]!); c.lineTo(x2, ys[2]!); c.lineTo(x1, ys[3]!); c.fill();
        c.globalAlpha = 1;
      }
    }
    if (this.measure) {
      const [a, b] = this.measure;
      area(Math.min(this.x(a.time), this.x(b.time)), Math.max(this.x(a.time), this.x(b.time)), a.price, b.price, this.color(b.price >= a.price ? 'up' : 'down'));
    }
  }
  private lines(c: CanvasRenderingContext2D, w: number, h: number) {
    c.font = this.font;
    c.textBaseline = 'middle';
    const labels: { x: number; y: number; text: string; color: string }[] = [];
    const across = (y: number, from: number, to: number) => { c.beginPath(); c.moveTo(from, y); c.lineTo(to, y); c.stroke(); };
    for (const d of this.all) {
      const color = this.color(d.tone);
      const strong = d.id === this.selected || d.id === this.hovered ? 1 : 0;
      c.strokeStyle = c.fillStyle = color;
      c.lineWidth = 1.5 + strong;
      c.setLineDash([]);
      const put = (x: number, y: number, text = d.label, tone = color) => { if (text) labels.push({ x, y, text, color: tone }); };
      const y = d.kind === 'vertical' ? 0 : this.y(d.price);
      if (y === null) continue;
      if (d.kind === 'level') {
        const left = Math.max(0, d.time === undefined ? 0 : this.x(d.time));
        across(y, left, w);
        put(left + 8, y);
      } else if (d.kind === 'zone') {
        put(Math.max(0, d.time === undefined ? 0 : this.x(d.time)) + 8, (y + (this.y(d.price2!) ?? y)) / 2);
      } else if (d.kind === 'trend' || d.kind === 'channel') {
        for (const offset of d.kind === 'channel' ? [0, d.offset!] : [0]) {
          const [x1, x2, y1, y2] = [this.x(d.time!), this.x(d.time2!), this.y(d.price + offset), this.y(d.price2! + offset)];
          if (y1 === null || y2 === null || x1 === x2) continue;
          c.lineWidth = 2 + strong;
          c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
          // Past its second point the line is a projection, so it is dashed. Its price grows evenly, which is a curve on a log scale.
          c.setLineDash([5, 5]);
          c.beginPath(); c.moveTo(x2, y2);
          const end = d.time2! + ((w - x2) / Math.max(1, x2 - x1)) * (d.time2! - d.time!);
          for (let i = 1; i <= 24 && x2 < w; i++) { const p = this.y(trendAt(d, d.time2! + ((end - d.time2!) * i) / 24) + offset); if (p !== null) c.lineTo(x2 + ((w - x2) * i) / 24, p); }
          c.stroke();
          c.setLineDash([]);
          for (const [px, py] of [[x1, y1], [x2, y2]]) { c.beginPath(); c.arc(px, py, 3, 0, 7); c.fill(); }
          if (!offset) { const at = Math.max(8, x1 + (x2 - x1) * 0.45); put(at, y1 + ((y2 - y1) / (x2 - x1)) * (at - x1) - 14); }
        }
      } else if (d.kind === 'fib') {
        const left = Math.min(this.x(d.time!), this.x(d.time2!));
        c.setLineDash([2, 4]);
        c.beginPath(); c.moveTo(this.x(d.time!), y); c.lineTo(this.x(d.time2!), this.y(d.price2!) ?? y); c.stroke();
        c.setLineDash([]);
        c.lineWidth = 1 + strong;
        for (const l of drawingLines(d, 0)) {
          const at = this.y(l.price);
          if (at === null) continue;
          c.globalAlpha = ['0', '1', '0.5', '0.618'].includes(l.name) ? 0.95 : 0.5;
          across(at, left, w);
          c.globalAlpha = 1;
          put(left + 4, at, `${l.name}  ${this.say(l.price)}`);
        }
        if (d.label) put(left + 4, y + 16);
      } else if (d.kind === 'plan') {
        const [l, r] = this.span(d);
        const reward = Math.abs(d.target! - d.price) / Math.abs(d.price - d.stop!);
        across(y, l, r);
        const pct = (p: number) => `${p >= d.price ? '+' : ''}${((p / d.price - 1) * 100).toFixed(2)}%`;
        put(l + 4, y, `${d.label ? `${d.label}: ` : ''}${d.target! > d.price ? 'Long' : 'Short'} ${this.say(d.price)}, ${reward.toFixed(1)} to 1`);
        for (const [p, name, tone] of [[d.target!, 'Target', 'up'], [d.stop!, 'Stop', 'down']] as const) {
          const at = this.y(p);
          if (at === null) continue;
          c.strokeStyle = this.color(tone);
          across(at, l, r);
          put(l + 4, at, `${name} ${this.say(p)}  ${pct(p)}`, this.color(tone));
        }
      } else if (d.kind === 'vertical') {
        const x = this.x(d.time!);
        c.setLineDash([4, 4]);
        c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke();
        put(x + 5, h - 26);
      } else {
        const x = this.x(d.time!);
        c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill();
        put(x + 9, y);
      }
    }
    c.setLineDash([]);
    if (this.measure) {
      const [a, b] = this.measure;
      const move = b.price - a.price;
      const minutes = Math.round(Math.abs(b.time - a.time) / 60_000);
      const long = minutes >= 1440 ? `${(minutes / 1440).toFixed(1)} days` : minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
      labels.push({ x: (this.x(a.time) + this.x(b.time)) / 2 - 70, y: (this.y(b.price) ?? 0) + (move >= 0 ? -14 : 14), color: this.color(move >= 0 ? 'up' : 'down'), text: `${move >= 0 ? '+' : ''}${((move / a.price) * 100).toFixed(2)}%  ${move >= 0 ? '+' : '-'}${this.say(Math.abs(move))}  ${Math.abs(Math.round(this.indexAt(b.time) - this.indexAt(a.time)))} candles, ${long}` });
    }
    // Labels that would sit on each other move down one line.
    const height = parseInt(this.font.match(/(\d+)px/)?.[1] ?? '12') + 5;
    const placed: { x: number; y: number; w: number }[] = [];
    for (const l of labels.sort((a, b) => a.y - b.y)) {
      const width = c.measureText(l.text).width + 10;
      l.x = Math.max(4, Math.min(l.x, w - width - 4));
      while (placed.some((p) => Math.abs(p.y - l.y) < height && p.x < l.x + width && l.x < p.x + p.w)) l.y += 2;
      placed.push({ x: l.x, y: l.y, w: width });
      c.globalAlpha = 0.9;
      c.fillStyle = this.back;
      c.fillRect(l.x, l.y - height / 2, width, height);
      c.globalAlpha = 1;
      c.fillStyle = l.color;
      c.fillText(l.text, l.x + 5, l.y + 0.5);
    }
    const chosen = this.all.find((d) => d.id === this.selected);
    if (chosen) for (const p of this.handles(chosen)) {
      c.beginPath(); c.arc(p.x, p.y, 5, 0, 7);
      c.fillStyle = this.back; c.fill();
      c.lineWidth = 2; c.strokeStyle = this.color(chosen.tone); c.stroke();
    }
  }
}
