import { useEffect, useRef } from 'react';
import { AreaSeries, CandlestickSeries, ColorType, createChart, createSeriesMarkers, CrosshairMode, HistogramSeries, LineSeries, LineStyle, type IChartApi, type IPriceLine, type ISeriesApi, type ISeriesMarkersPluginApi, type Time } from 'lightweight-charts';
import type { Drawing, OrderRecord } from '../shared/types';
import { orderLines, type OrderLine } from '../shared/order';
import { usd } from './format';
import { Overlay } from './overlay';
import { useTheme } from './theme';

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const local = (ms: number) => Math.floor(ms / 1000 - new Date(ms).getTimezoneOffset() * 60) as Time;

function open(el: HTMLElement) {
  return createChart(el, {
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: css('--muted'), fontFamily: css('--chart-font'), fontSize: Number(css('--chart-size')) },
    grid: { vertLines: { visible: false }, horzLines: { color: css('--line') } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3 },
    crosshair: { mode: CrosshairMode.Normal },
  });
}

const digits = (p: number) => (p >= 1000 ? 1 : p >= 10 ? 2 : p >= 0.1 ? 4 : 7);

const NONE: Drawing[] = [];
const worth = (o: OrderRecord) => {
  const level = o.stopLossPrice ?? o.takeProfitPrice ?? o.triggerPrice ?? o.price;
  // Orders read back from an exchange carry no value. On a dollar spot market it is plain to see.
  const value = o.valueUsd || (level && /\/(USDT|USDC|USD)$/.test(o.symbol) ? o.amount * level : 0);
  return value ? usd(value, 0) : String(o.amount);
};

export function CandleChart({ rows, fills, resting, drawings = NONE }: { rows?: number[][]; fills: OrderRecord[]; resting: OrderRecord[]; drawings?: Drawing[] }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<{ api: IChartApi; candles: ISeriesApi<'Candlestick'>; volume: ISeriesApi<'Histogram'>; markers: ISeriesMarkersPluginApi<Time>; overlay: Overlay; lines: Map<string, IPriceLine>; first?: number; last: number } | undefined>(undefined);
  const theme = useTheme();
  useEffect(() => {
    const api = open(el.current!);
    const [up, down] = [css('--up'), css('--down')];
    const candles = api.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false });
    const volume = api.addSeries(HistogramSeries, { priceScaleId: '', priceFormat: { type: 'volume' }, color: css('--volume'), lastValueVisible: false, priceLineVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: 0.2 } });
    const tones = { up, down, accent: css('--accent'), muted: css('--muted') };
    const overlay = new Overlay((t) => tones[t ?? 'accent'], `${css('--chart-size')}px ${css('--chart-font')}`, css('--bg'));
    candles.attachPrimitive(overlay);
    chart.current = { api, candles, volume, markers: createSeriesMarkers(candles, []), overlay, lines: new Map(), last: 0 };
    return () => {
      chart.current = undefined;
      api.remove();
    };
  }, [theme]);
  useEffect(() => {
    const c = chart.current;
    if (!c || !rows?.length) return;
    const bar = (r: number[]) => ({ time: local(r[0]), open: r[1], high: r[2], low: r[3], close: r[4] });
    const vol = (r: number[]) => ({ time: local(r[0]), value: r[5] });
    if (c.first === undefined || rows[0][0] < c.first || rows[rows.length - 1][0] < c.last) {
      const d = digits(rows[rows.length - 1][4]);
      c.candles.applyOptions({ priceFormat: { type: 'price', precision: d, minMove: 10 ** -d } });
      c.candles.setData(rows.map(bar));
      c.volume.setData(rows.map(vol));
      c.api.timeScale().setVisibleLogicalRange({ from: rows.length - 90, to: rows.length + 14 });
      c.first = rows[0][0];
    } else {
      for (const r of rows.slice(-5)) {
        if (r[0] < c.last) continue;
        c.candles.update(bar(r));
        c.volume.update(vol(r));
      }
    }
    c.last = rows[rows.length - 1][0];
  }, [rows, theme]);
  useEffect(() => {
    const c = chart.current;
    if (!c || !rows?.length) return;
    const step = rows.length > 1 ? rows[1][0] - rows[0][0] : 60_000;
    // Fills of one side in one candle share an arrow, so a busy strategy stays readable.
    const groups = new Map<string, { time: number; side: string; count: number; usd: number }>();
    for (const f of fills) {
      const at = f.filledAt ?? f.time;
      if (at < rows[0][0]) continue;
      const time = at - (at % step);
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
  }, [fills, rows?.length, theme]);
  useEffect(() => {
    const c = chart.current;
    if (!c || !rows?.length) return;
    // Several orders at one price are one line, or their labels would pile up.
    const wanted = new Map<string, OrderLine & { count: number }>();
    for (const l of resting.flatMap((o) => orderLines(o, worth(o)))) {
      const id = `${l.price}|${l.tone}|${l.waiting}`;
      const old = wanted.get(id);
      wanted.set(id, old ? { ...old, count: old.count + 1, title: `${old.title.split(' ')[0]} x${old.count + 1}` } : { ...l, count: 1 });
    }
    for (const [id, line] of c.lines) if (!wanted.has(id)) { c.candles.removePriceLine(line); c.lines.delete(id); }
    for (const [id, l] of wanted) {
      // Dashes rest in the book now. Dots wait for the market to get there.
      const options = { price: l.price, color: css(l.tone === 'up' ? '--up' : '--down'), lineWidth: 2 as const, lineStyle: l.waiting ? LineStyle.Dotted : LineStyle.Dashed, axisLabelVisible: true, title: l.title };
      const old = c.lines.get(id);
      if (old) old.applyOptions(options);
      else c.lines.set(id, c.candles.createPriceLine(options));
    }
    c.overlay.set(drawings, [...wanted.values()].map((l) => l.price), rows);
  }, [resting, drawings, rows?.length, theme]);
  return <div ref={el} className="fill" />;
}

export interface Line {
  label: string;
  color: string;
  points: [number, number][];
}

/** Lines on a shared scale. The legend names them, so color is never the only key. */
export function LineChart({ lines, area, format }: { lines: Line[]; area?: boolean; format?: (v: number) => string }) {
  const el = useRef<HTMLDivElement>(null);
  const theme = useTheme();
  const shape = lines.map((l) => l.label + l.color).join('|');
  const series = useRef<ISeriesApi<'Line' | 'Area'>[]>([]);
  const api = useRef<IChartApi | undefined>(undefined);
  useEffect(() => {
    const chart = open(el.current!);
    api.current = chart;
    series.current = lines.map((l) => {
      const color = css(l.color);
      const options = { lineWidth: 2 as const, priceLineVisible: false, ...(format && { priceFormat: { type: 'custom' as const, formatter: format, minMove: 0.01 } }) };
      return area
        ? chart.addSeries(AreaSeries, { ...options, lineColor: color, topColor: `${color}33`, bottomColor: `${color}00` })
        : chart.addSeries(LineSeries, { ...options, color });
    });
    return () => {
      series.current = [];
      chart.remove();
    };
  }, [shape, theme, area]);
  useEffect(() => {
    lines.forEach((l, i) => {
      const byTime = new Map(l.points.filter((p) => Number.isFinite(p[1])).map((p) => [local(p[0]), p[1]]));
      series.current[i]?.setData([...byTime].map(([time, value]) => ({ time, value })).sort((a, b) => Number(a.time) - Number(b.time)));
    });
  }, [lines, shape, theme, area]);
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current && !area) return;
    if (lines.some((l) => l.points.length > 1)) {
      api.current?.timeScale().fitContent();
      fitted.current = true;
    }
  }, [lines, theme]);
  return (
    <div className="fill column">
      {lines.length > 1 && <div className="legend">{lines.map((l) => <span key={l.label}><i style={{ background: `var(${l.color})` }} />{l.label}</span>)}</div>}
      <div ref={el} className="grow" />
    </div>
  );
}
