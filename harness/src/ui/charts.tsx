import { useEffect, useRef } from 'react';
import { AreaSeries, ColorType, createChart, CrosshairMode, LineSeries, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import { useTheme } from './theme';

export const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const local = (ms: number) => Math.floor(ms / 1000 - new Date(ms).getTimezoneOffset() * 60) as Time;

export function open(el: HTMLElement) {
  // The chart library asks for its logo on the chart or a notice with a link. The notice is in Settings, About.
  return createChart(el, {
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: css('--muted'), fontFamily: css('--chart-font'), fontSize: Number(css('--chart-size')), attributionLogo: false },
    grid: { vertLines: { visible: false }, horzLines: { color: css('--line') } },
    rightPriceScale: { borderVisible: false },
    timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 3 },
    crosshair: { mode: CrosshairMode.Normal },
  });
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
