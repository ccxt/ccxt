import { useEffect, useRef } from 'react';
import { AreaSeries, CandlestickSeries, ColorType, createChart, createSeriesMarkers, CrosshairMode, HistogramSeries, LineSeries, type IChartApi, type ISeriesApi, type ISeriesMarkersPluginApi, type Time } from 'lightweight-charts';
import type { OrderRecord } from '../shared/types';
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

export function CandleChart({ rows, fills }: { rows?: number[][]; fills: OrderRecord[] }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<{ api: IChartApi; candles: ISeriesApi<'Candlestick'>; volume: ISeriesApi<'Histogram'>; markers: ISeriesMarkersPluginApi<Time>; first?: number; last: number } | undefined>(undefined);
  const theme = useTheme();
  useEffect(() => {
    const api = open(el.current!);
    const [up, down] = [css('--up'), css('--down')];
    const candles = api.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false });
    const volume = api.addSeries(HistogramSeries, { priceScaleId: '', priceFormat: { type: 'volume' }, color: css('--volume'), lastValueVisible: false, priceLineVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    candles.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: 0.2 } });
    chart.current = { api, candles, volume, markers: createSeriesMarkers(candles, []), last: 0 };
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
      c.api.timeScale().setVisibleLogicalRange({ from: rows.length - 120, to: rows.length + 3 });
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
    c.markers.setMarkers(
      fills
        .filter((f) => f.time >= rows[0][0])
        .map((f) => ({ time: local(f.time - (f.time % step)), position: f.side === 'buy' ? ('belowBar' as const) : ('aboveBar' as const), shape: f.side === 'buy' ? ('arrowUp' as const) : ('arrowDown' as const), color: css(f.side === 'buy' ? '--up' : '--down') }))
        .sort((a, b) => Number(a.time) - Number(b.time)),
    );
  }, [fills, rows?.length, theme]);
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
