import type { AutoscaleInfo, IChartApi, ISeriesApi, ISeriesPrimitive, SeriesAttachedParameter, Time } from 'lightweight-charts';
import type { Drawing } from '../shared/types';

/** Draws the AI's levels, trend lines, zones and notes on a candle chart. */
export class Overlay implements ISeriesPrimitive<Time> {
  private chart?: IChartApi;
  private series?: ISeriesApi<'Candlestick'>;
  private redraw?: () => void;
  private drawings: Drawing[] = [];
  private start = 0;
  private step = 1;
  private rows: number[][] = [];
  /** Prices that should stay in view if they are close enough. */
  private keep: number[] = [];

  constructor(private color: (tone?: Drawing['tone']) => string, private font: string, private back: string) {}

  attached(p: SeriesAttachedParameter<Time>) {
    this.chart = p.chart as IChartApi;
    this.series = p.series as ISeriesApi<'Candlestick'>;
    this.redraw = p.requestUpdate;
  }
  detached() {
    this.redraw = undefined;
  }
  set(drawings: Drawing[], orderPrices: number[], rows: number[][]) {
    this.drawings = drawings;
    this.start = rows[0][0];
    this.step = rows.length > 1 ? rows[1][0] - rows[0][0] : 60_000;
    this.rows = rows;
    this.keep = [...orderPrices, ...drawings.flatMap((d) => (d.kind === 'trend' ? [] : [d.price, d.price2 ?? d.price]))];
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
  private x(time: number) {
    return this.chart!.timeScale().logicalToCoordinate(((time - this.start) / this.step) as any);
  }
  paneViews() {
    const layer = (zOrder: 'bottom' | 'top', draw: (c: CanvasRenderingContext2D, w: number) => void) => ({
      zOrder: () => zOrder,
      renderer: () => ({ draw: (target: any) => target.useMediaCoordinateSpace(({ context, mediaSize }: any) => { context.save(); draw(context, mediaSize.width); context.restore(); }) }),
    });
    return [layer('bottom', (c, w) => this.zones(c, w)), layer('top', (c, w) => this.lines(c, w))];
  }
  private zones(c: CanvasRenderingContext2D, w: number) {
    for (const d of this.drawings) {
      if (d.kind !== 'zone') continue;
      const [a, b] = [this.series!.priceToCoordinate(d.price), this.series!.priceToCoordinate(d.price2!)];
      if (a === null || b === null) continue;
      const left = Math.max(0, d.time ? (this.x(d.time) ?? 0) : 0);
      c.fillStyle = this.color(d.tone);
      c.globalAlpha = 0.16;
      c.fillRect(left, Math.min(a, b), w - left, Math.max(2, Math.abs(a - b)));
      c.globalAlpha = 0.6;
      c.fillRect(left, Math.min(a, b), w - left, 1);
      c.fillRect(left, Math.max(a, b), w - left, 1);
      c.globalAlpha = 1;
    }
  }
  private lines(c: CanvasRenderingContext2D, w: number) {
    c.font = this.font;
    c.textBaseline = 'middle';
    const labels: { x: number; y: number; text: string; color: string }[] = [];
    for (const d of this.drawings) {
      const y = this.series!.priceToCoordinate(d.price);
      if (y === null) continue;
      const color = this.color(d.tone);
      c.strokeStyle = c.fillStyle = color;
      c.lineWidth = 1.5;
      let at = { x: 8, y: y as number };
      if (d.kind === 'level') {
        const left = Math.max(0, d.time ? (this.x(d.time) ?? 0) : 0);
        c.beginPath(); c.moveTo(left, y); c.lineTo(w, y); c.stroke();
        at = { x: left + 8, y };
      } else if (d.kind === 'zone') {
        const y2 = this.series!.priceToCoordinate(d.price2!) ?? y;
        at = { x: Math.max(0, d.time ? (this.x(d.time) ?? 0) : 0) + 8, y: (y + y2) / 2 };
      } else if (d.kind === 'trend') {
        const [x1, x2, y2] = [this.x(d.time!), this.x(d.time2!), this.series!.priceToCoordinate(d.price2!)];
        if (x1 === null || x2 === null || y2 === null || x1 === x2) continue;
        const slope = (y2 - y) / (x2 - x1);
        c.lineWidth = 2;
        c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y2); c.stroke();
        // Past its second point the line is a projection, so it is dashed.
        c.setLineDash([5, 5]);
        c.beginPath(); c.moveTo(x2, y2); c.lineTo(w, y2 + slope * (w - x2)); c.stroke();
        for (const [px, py] of [[x1, y], [x2, y2]]) { c.beginPath(); c.arc(px, py, 3.5, 0, 7); c.fill(); }
        at = { x: Math.max(8, x1 + (x2 - x1) * 0.45), y: y + slope * (Math.max(8, x1 + (x2 - x1) * 0.45) - x1) - 14 };
      } else {
        const x = this.x(d.time!);
        if (x === null) continue;
        c.beginPath(); c.arc(x, y, 4, 0, 7); c.fill();
        at = { x: x + 9, y };
      }
      c.setLineDash([]);
      if (d.label) labels.push({ ...at, text: d.label, color });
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
  }
}
