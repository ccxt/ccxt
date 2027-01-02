import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { AreaSeries, BarSeries, CandlestickSeries, createSeriesMarkers, HistogramSeries, LineSeries, LineStyle, PriceScaleMode, type IChartApi, type IPriceLine, type ISeriesApi, type ISeriesMarkersPluginApi, type LogicalRange, type SeriesType, type Time } from 'lightweight-charts';
import type { OrderRecord } from '../shared/types';
import { cleanDrawing, computeIndicator, dragDrawing, heikin, indicatorName, INDICATORS, type ChartScale, type ChartStyle, type ChartView, type Drawing, type DrawingKind, type Indicator } from '../shared/chart';
import { orderLines, type OrderLine } from '../shared/order';
import { css, local, open } from './charts';
import { amount, price, usd } from './format';
import { Overlay, type Spot } from './overlay';
import { useTheme } from './theme';

export type Tool = DrawingKind | 'measure';
export interface ChartActions {
  zoom(factor: number): void;
  latest(): void;
  reset(): void;
}
export interface MenuAt extends Spot { x: number; y: number }

const digits = (p: number) => (p >= 1000 ? 1 : p >= 10 ? 2 : p >= 0.1 ? 4 : 7);
const worth = (o: OrderRecord) => {
  const level = o.stopLossPrice ?? o.takeProfitPrice ?? o.triggerPrice ?? o.price;
  // Orders read back from an exchange carry no value. On a dollar spot market it is plain to see.
  const value = o.valueUsd || (level && /\/(USDT|USDC|USD)$/.test(o.symbol) ? o.amount * level : 0);
  return value ? usd(value, 0) : String(o.amount);
};
const COLORS = ['--s2', '--s4', '--s1', '--s3'];
const MODES: Record<ChartScale, PriceScaleMode> = { normal: PriceScaleMode.Normal, log: PriceScaleMode.Logarithmic, percent: PriceScaleMode.Percentage };
/** Where each chart was scrolled to, so it is still there after a change of desk or size. */
const places = new Map<string, { from: number; to: number }>();
const newId = () => `draw_${crypto.randomUUID().slice(0, 13)}`;

interface Live {
  api: IChartApi;
  main: ISeriesApi<SeriesType>;
  /** Heikin Ashi candles are averages, so the price on the scale needs a line of its own. */
  real?: IPriceLine;
  volume: ISeriesApi<'Histogram'>;
  markers: ISeriesMarkersPluginApi<Time>;
  overlay: Overlay;
  lines: Map<string, IPriceLine>;
  studies: { indicator: Indicator; color: string; series: ISeriesApi<SeriesType>[] }[];
  first?: number;
  last: number;
  count: number;
}

export interface PriceChartProps {
  place: string;
  rows: number[][];
  style: ChartStyle;
  scale: ChartScale;
  indicators: Indicator[];
  fills: OrderRecord[];
  resting: OrderRecord[];
  drawings: Drawing[];
  selected?: string;
  tool?: Tool;
  magnet: boolean;
  go?: { from: number; to: number; at: number };
  actions: Ref<ChartActions>;
  onSelect(id?: string): void;
  onToolDone(): void;
  onSave(d: Drawing): void;
  onRemove(id: string): void;
  onUndo(): void;
  onMenu(at: MenuAt): void;
  onView(v: Omit<ChartView, 'selected'>): void;
  onOlder(): void;
}

export function PriceChart(p: PriceChartProps) {
  const { rows, style, scale, indicators, fills, resting, drawings, selected, tool } = p;
  const el = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const live = useRef<Live | undefined>(undefined);
  /** Mouse handlers are attached once, and read the newest props here. */
  const now = useRef(p);
  now.current = p;
  const theme = useTheme();
  const [hover, setHover] = useState<number>();
  const studyKey = indicators.map(indicatorName).join('|');

  useEffect(() => {
    const api = open(el.current!);
    const [up, down, accent] = [css('--up'), css('--down'), css('--accent')];
    const main: ISeriesApi<SeriesType> =
      style === 'bars' ? api.addSeries(BarSeries, { upColor: up, downColor: down, thinBars: false })
      : style === 'line' ? api.addSeries(LineSeries, { color: accent, lineWidth: 2 })
      : style === 'area' ? api.addSeries(AreaSeries, { lineColor: accent, topColor: `${accent}44`, bottomColor: `${accent}00`, lineWidth: 2 })
      : api.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false, ...(style === 'heikin' && { lastValueVisible: false, priceLineVisible: false }) });
    const volume = api.addSeries(HistogramSeries, { priceScaleId: '', priceFormat: { type: 'volume' }, color: css('--volume'), lastValueVisible: false, priceLineVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    main.priceScale().applyOptions({ scaleMargins: { top: 0.08, bottom: 0.2 } });
    const tones = { up, down, accent, muted: css('--muted') };
    const overlay = new Overlay((t) => tones[t ?? 'accent'], `${css('--chart-size')}px ${css('--chart-font')}`, css('--bg'), (v) => price(v));
    main.attachPrimitive(overlay);
    live.current = { api, main, volume, markers: createSeriesMarkers(main, []), overlay, lines: new Map(), studies: [], last: 0, count: 0 };
    let timer: ReturnType<typeof setTimeout>;
    const moved = (range: LogicalRange | null) => {
      const c = live.current;
      if (!range || !c || c.first === undefined) return;
      const [from, to] = [overlay.timeOf(Math.round(range.from)), overlay.timeOf(Math.round(range.to))];
      places.set(now.current.place, { from, to });
      if (range.from < 15) now.current.onOlder();
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (live.current !== c) return;
        const [high, low] = [c.main.coordinateToPrice(0), c.main.coordinateToPrice(api.paneSize(0).height)];
        if (high !== null && low !== null) now.current.onView({ from, to, low: low as number, high: high as number });
      }, 400);
    };
    api.timeScale().subscribeVisibleLogicalRangeChange(moved);
    api.subscribeCrosshairMove((e) => setHover(e.logical === undefined ? undefined : (e.logical as number)));
    return () => {
      clearTimeout(timer);
      live.current = undefined;
      api.remove();
    };
  }, [theme, style]);

  useEffect(() => {
    live.current?.main.priceScale().applyOptions({ mode: MODES[scale] });
  }, [scale, theme, style]);

  useEffect(() => {
    const c = live.current;
    if (!c) return;
    c.studies.forEach((s) => s.series.forEach((x) => c.api.removeSeries(x)));
    let pane = 0;
    c.studies = indicators.map((indicator, i) => {
      const color = css(COLORS[i % COLORS.length]);
      const at = INDICATORS[indicator.kind].pane ? ++pane : 0;
      const line = (tone: string, width: 1 | 2 = 2) => c.api.addSeries(LineSeries, { color: tone, lineWidth: width, priceLineVisible: false, lastValueVisible: at > 0, crosshairMarkerVisible: false, priceFormat: { type: 'price', precision: 2, minMove: 0.01 } }, at);
      const series: ISeriesApi<SeriesType>[] = computeIndicator(indicator, []).map((l, n) =>
        l.name === 'histogram' ? c.api.addSeries(HistogramSeries, { color: css('--volume'), priceLineVisible: false, lastValueVisible: false }, at) : line(at > 0 && n ? css('--muted') : color, at > 0 || indicator.kind === 'bollinger' ? 1 : 2));
      if (indicator.kind === 'rsi' || indicator.kind === 'stochastic') for (const level of indicator.kind === 'rsi' ? [30, 70] : [20, 80]) series[0].createPriceLine({ price: level, color: css('--line'), lineStyle: LineStyle.Dashed, lineWidth: 1, axisLabelVisible: false, title: '' });
      return { indicator, color, series };
    });
    c.api.panes().forEach((x, i) => x.setStretchFactor(i ? 1 : 3.5));
    c.count = 0; // fill the new lines from the start
  }, [studyKey, theme, style]);

  const shown = useMemo(() => (style === 'heikin' ? heikin(rows) : rows), [rows, style]);
  const values = useMemo(() => indicators.map((i) => computeIndicator(i, rows)), [rows, studyKey]);
  useEffect(() => {
    const c = live.current;
    if (!c || !rows.length) return;
    const plain = style === 'line' || style === 'area';
    const bar = (r: number[]): any => (plain ? { time: local(r[0]), value: r[4] } : { time: local(r[0]), open: r[1], high: r[2], low: r[3], close: r[4] });
    const vol = (r: number[]) => ({ time: local(r[0]), value: r[5] ?? 0 });
    const scaleOf = c.api.timeScale();
    c.overlay.setRows(rows);
    const fresh = c.first === undefined;
    if (fresh || rows[0][0] !== c.first || rows[rows.length - 1][0] < c.last) {
      const d = digits(rows[rows.length - 1][4]);
      c.main.applyOptions({ priceFormat: { type: 'price', precision: d, minMove: 10 ** -d } });
      const range = scaleOf.getVisibleLogicalRange();
      const added = fresh ? 0 : rows.findIndex((r) => r[0] === c.first);
      c.main.setData(shown.map(bar));
      c.volume.setData(rows.map(vol));
      c.first = rows[0][0];
      const place = places.get(p.place);
      if (fresh) scaleOf.setVisibleLogicalRange(place ? { from: c.overlay.indexAt(place.from), to: c.overlay.indexAt(place.to) } : { from: rows.length - 90, to: rows.length + 14 });
      // Older candles push every position to the right, so the view has to move along to stay where it was.
      else if (range && added > 0) scaleOf.setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
      c.count = 0;
    } else {
      shown.slice(-5).forEach((r) => { if (r[0] >= c.last) c.main.update(bar(r)); });
      rows.slice(-5).forEach((r) => { if (r[0] >= c.last) c.volume.update(vol(r)); });
    }
    if (style === 'heikin') {
      const [, first, , , last] = rows[rows.length - 1];
      const line = { price: last, color: css(last >= first ? '--up' : '--down'), lineWidth: 1 as const, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: '' };
      if (c.real) c.real.applyOptions(line);
      else c.real = c.main.createPriceLine(line);
    }
    c.last = rows[rows.length - 1][0];
    const all = c.count !== rows.length;
    c.studies.forEach((s, i) => values[i]?.forEach((l, n) => {
      const point = (at: number) => ({ time: local(rows[at][0]), value: l.values[at]! });
      if (all) s.series[n]?.setData(rows.flatMap((_, at) => (l.values[at] === undefined ? [] : [point(at)])));
      else if (l.values[rows.length - 1] !== undefined) s.series[n]?.update(point(rows.length - 1));
    }));
    c.count = rows.length;
  }, [rows, shown, values, theme, style, studyKey]);

  useEffect(() => {
    const c = live.current;
    if (!c || !p.go || !rows.length) return;
    c.api.timeScale().setVisibleLogicalRange({ from: c.overlay.indexAt(p.go.from), to: c.overlay.indexAt(p.go.to) });
    c.main.priceScale().applyOptions({ autoScale: true });
  }, [p.go?.at]);

  useEffect(() => {
    const c = live.current;
    if (!c || !rows.length) return;
    const step = rows.length > 1 ? rows[rows.length - 1][0] - rows[rows.length - 2][0] : 60_000;
    // Fills of one side in one candle share an arrow, so a busy strategy stays readable.
    const groups = new Map<string, { time: number; side: string; count: number; usd: number }>();
    for (const f of fills) {
      const at = f.filledAt ?? f.time;
      if (at < rows[0][0]) continue;
      const time = at - ((at - rows[0][0]) % step);
      const g = groups.get(time + f.side) ?? { time, side: f.side, count: 0, usd: 0 };
      g.count++;
      g.usd += f.valueUsd * Math.min(1, f.filled / f.amount);
      groups.set(time + f.side, g);
    }
    c.markers.setMarkers(
      [...groups.values()]
        .map((g) => ({ time: local(g.time), position: g.side === 'buy' ? ('belowBar' as const) : ('aboveBar' as const), shape: g.side === 'buy' ? ('arrowUp' as const) : ('arrowDown' as const), color: css(g.side === 'buy' ? '--up' : '--down'), text: usd(g.usd, 0), size: 1.6 }))
        .sort((a, b) => Number(a.time) - Number(b.time)),
    );
  }, [fills, rows.length, theme, style]);

  useEffect(() => {
    const c = live.current;
    if (!c) return;
    // Several orders at one price are one line, or their labels would pile up.
    const wanted = new Map<string, OrderLine & { count: number }>();
    for (const l of resting.flatMap((o) => orderLines(o, worth(o)))) {
      const id = `${l.price}|${l.tone}|${l.waiting}`;
      const old = wanted.get(id);
      wanted.set(id, old ? { ...old, count: old.count + 1, title: `${old.title.split(' ')[0]} x${old.count + 1}` } : { ...l, count: 1 });
    }
    for (const [id, line] of c.lines) if (!wanted.has(id)) { c.main.removePriceLine(line); c.lines.delete(id); }
    for (const [id, l] of wanted) {
      // Dashes rest in the book now. Dots wait for the market to get there.
      const options = { price: l.price, color: css(l.tone === 'up' ? '--up' : '--down'), lineWidth: 2 as const, lineStyle: l.waiting ? LineStyle.Dotted : LineStyle.Dashed, axisLabelVisible: true, title: l.title };
      const old = c.lines.get(id);
      if (old) old.applyOptions(options);
      else c.lines.set(id, c.main.createPriceLine(options));
    }
    c.overlay.set(drawings, [...wanted.values()].map((l) => l.price));
  }, [resting, drawings, rows.length, theme, style]);

  useEffect(() => {
    const c = live.current;
    if (!c) return;
    c.overlay.selected = selected;
    c.overlay.update();
  }, [selected, theme, style]);

  const cancel = useRef(() => {});
  useEffect(() => { cancel.current(); }, [tool]);

  // Drawing, moving and choosing. Listeners sit in front of the chart's own, which must not scroll during a drag.
  useEffect(() => {
    const root = box.current!;
    let points: Spot[] = [];
    let pressed: { x: number; y: number } | undefined;
    let drag: { drawing: Drawing; handle?: string; from: Spot; moved: boolean } | undefined;
    const still = (on: boolean) => live.current?.api.applyOptions({ handleScroll: !on, handleScale: !on });
    const place = (e: MouseEvent) => {
      const c = live.current;
      if (!c || !now.current.rows.length) return undefined;
      const r = el.current!.getBoundingClientRect();
      const [x, y] = [e.clientX - r.left, e.clientY - r.top];
      if (x < 0 || y < 0 || x > c.api.timeScale().width() || y > c.api.paneSize(0).height) return undefined;
      return { x, y, c };
    };
    const reset = () => {
      points = [];
      const o = live.current?.overlay;
      if (o) { o.draft = undefined; if (now.current.tool !== undefined) o.measure = undefined; o.update(); }
    };
    cancel.current = reset;
    const make = (kind: DrawingKind, pts: Spot[]): Drawing | undefined => {
      const [a, b, third] = pts;
      const step = now.current.rows.length > 1 ? now.current.rows[1][0] - now.current.rows[0][0] : 60_000;
      const base = { id: 'draw_new', by: 'user' as const, kind, price: a.price, time: a.time };
      try {
        if (kind === 'level') return cleanDrawing({ kind, price: a.price }, base.id, 'user');
        if (kind === 'vertical') return cleanDrawing({ ...base, tone: 'muted' }, base.id, 'user');
        if (kind === 'note') return cleanDrawing({ ...base, label: 'Note' }, base.id, 'user');
        if (kind === 'plan') {
          // A start to adjust: risk about two usual candles, aim for twice that, on the side the recent candles lean to.
          const recent = now.current.rows.slice(-30);
          const size = (recent.reduce((s, r) => s + r[2] - r[3], 0) / recent.length) * 2.5 || a.price * 0.01;
          const last = now.current.rows[now.current.rows.length - 1][4];
          const long = b ? b.price > a.price : a.price <= last;
          const reach = b && Math.abs(b.price - a.price) > size / 4 ? Math.abs(b.price - a.price) : size * 2;
          return cleanDrawing({ ...base, time2: a.time + 30 * step, target: a.price + (long ? reach : -reach), stop: a.price - (long ? reach / 2 : -reach / 2) }, base.id, 'user');
        }
        if (!b) return undefined;
        const [l, r] = b.time < a.time && kind !== 'fib' ? [b, a] : [a, b];
        const d: any = { ...base, price: l.price, time: l.time, price2: r.price, time2: r.time === l.time ? r.time + step : r.time };
        if (kind === 'channel') d.offset = third ? third.price - (l.price + ((r.price - l.price) * (third.time - l.time)) / (d.time2 - l.time)) : (Math.abs(r.price - l.price) || l.price * 0.005) * 0.001;
        return cleanDrawing(d, base.id, 'user');
      } catch {
        return undefined;
      }
    };
    const needs = (t: Tool) => (['level', 'vertical', 'note', 'plan'].includes(t) ? 1 : t === 'channel' ? 3 : 2);
    const finish = () => {
      const { tool: t, onSave, onSelect, onToolDone } = now.current;
      const o = live.current?.overlay;
      if (t && t !== 'measure') {
        const d = make(t, points);
        if (d) { const saved = { ...d, id: newId() }; onSave(saved); onSelect(saved.id); }
      }
      points = [];
      if (o) { o.draft = undefined; o.update(); }
      onToolDone();
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('[data-over]')) return;
      const at = place(e);
      if (!at) return;
      const { c, x, y } = at;
      const { tool: t, magnet, onSelect } = now.current;
      if (t) {
        const s = c.overlay.spot(x, y, magnet !== e.ctrlKey);
        if (!s) return;
        still(true);
        pressed = { x, y };
        if (t === 'measure' && !points.length) c.overlay.measure = [s, s];
        points.push(s);
        if (points.length >= needs(t)) { pressed = undefined; finish(); setTimeout(() => still(false)); }
        return;
      }
      if (c.overlay.measure) { c.overlay.measure = undefined; c.overlay.update(); }
      const hit = c.overlay.hit(x, y);
      onSelect(hit?.drawing.id);
      const from = hit && c.overlay.spot(x, y);
      if (!hit || !from) return;
      still(true);
      drag = { ...hit, from, moved: false };
      root.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      const at = place(e);
      if (!at) return;
      const { c, x, y } = at;
      const { tool: t, magnet } = now.current;
      const s = c.overlay.spot(x, y, magnet !== e.ctrlKey && (Boolean(t) || Boolean(drag?.handle)));
      if (drag && s) {
        if (!drag.moved && s.time === drag.from.time && Math.abs((c.overlay.y(s.price) ?? 0) - (c.overlay.y(drag.from.price) ?? 0)) < 3) return;
        drag.moved = true;
        c.overlay.draft = dragDrawing(drag.drawing, drag.handle, drag.from, s);
        c.overlay.update();
      } else if (t && s && points.length) {
        if (t === 'measure') c.overlay.measure = [points[0], s];
        else c.overlay.draft = make(t, [...points, s]);
        c.overlay.update();
      } else if (!t && !e.buttons) {
        const hit = c.overlay.hit(x, y);
        if (hit?.drawing.id !== c.overlay.hovered) { c.overlay.hovered = hit?.drawing.id; c.overlay.update(); }
        root.style.cursor = hit ? (hit.handle ? 'grab' : 'pointer') : '';
      }
    };
    const up = (e: PointerEvent) => {
      const c = live.current;
      if (drag) {
        const d = c?.overlay.draft;
        const { moved } = drag;
        drag = undefined;
        if (d && moved) now.current.onSave(d);
        if (c) c.overlay.draft = undefined;
        still(false);
      } else if (pressed && now.current.tool) {
        const at = place(e);
        still(false);
        // A press, drag and release draws in one go. Two clicks work too.
        if (at && points.length === 1 && Math.hypot(at.x - pressed.x, at.y - pressed.y) > 8) {
          const s = at.c.overlay.spot(at.x, at.y, now.current.magnet !== e.ctrlKey);
          if (s) points.push(s);
          if (points.length >= needs(now.current.tool)) finish();
        }
        pressed = undefined;
      }
    };
    const menu = (e: MouseEvent) => {
      const at = place(e);
      if (!at) return;
      e.preventDefault();
      const s = at.c.overlay.spot(at.x, at.y);
      if (now.current.tool) { reset(); now.current.onToolDone(); return; }
      const hit = at.c.overlay.hit(at.x, at.y);
      now.current.onSelect(hit?.drawing.id);
      if (s && !hit) now.current.onMenu({ ...s, x: at.x, y: at.y });
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea, dialog')) return;
      const { selected: id, onRemove, onSelect, onToolDone, onUndo } = now.current;
      if (e.key === 'Escape') { reset(); if (live.current) { live.current.overlay.measure = undefined; live.current.overlay.update(); } onToolDone(); onSelect(undefined); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && id) onRemove(id);
      else if (e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey)) onUndo();
      else return;
      e.preventDefault();
    };
    const off = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['contextmenu', menu], ['keydown', key]].map(([name, f]: any) => {
      root.addEventListener(name, f, true);
      return () => root.removeEventListener(name, f, true);
    });
    return () => off.forEach((f) => f());
  }, []);

  useImperativeHandle(p.actions, () => ({
    zoom: (factor) => {
      const t = live.current?.api.timeScale();
      const r = t?.getVisibleLogicalRange();
      if (r) t!.setVisibleLogicalRange({ from: r.to - Math.max(8, (r.to - r.from) * factor), to: r.to });
    },
    latest: () => live.current?.api.timeScale().scrollToRealTime(),
    reset: () => {
      const c = live.current;
      if (!c) return;
      c.api.timeScale().setVisibleLogicalRange({ from: rows.length - 90, to: rows.length + 14 });
      c.main.priceScale().applyOptions({ autoScale: true });
    },
  }));

  const at = hover === undefined ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, hover));
  const bar = rows[at];
  return (
    <div ref={box} className={`fill relative pricechart ${tool ? 'drawing' : ''}`} tabIndex={0} aria-label="Price chart">
      <div ref={el} className="fill" />
      {bar && (
        <div className="chart-legend num">
          <span className={bar[4] >= bar[1] ? 'up' : 'down'}>O {price(bar[1])} H {price(bar[2])} L {price(bar[3])} C {price(bar[4])}</span> <span className="muted">Vol {amount(bar[5] ?? 0)}</span>
          {indicators.map((i, n) => <div key={indicatorName(i)} style={{ color: `var(${COLORS[n % COLORS.length]})` }}>{indicatorName(i)} {(values[n] ?? []).filter((l) => l.name !== 'histogram').map((l) => (l.values[at] === undefined ? '–' : INDICATORS[i.kind].pane ? l.values[at]!.toFixed(2) : price(l.values[at]))).join('  ')}</div>)}
        </div>
      )}
    </div>
  );
}
