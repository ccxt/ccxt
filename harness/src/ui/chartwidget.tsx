import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { CHART_STYLES, DRAWING_NAMES, INDICATORS, indicatorName, timeframeMs, type ChartProps, type ChartScale, type ChartStyle, type Drawing, type Indicator, type IndicatorKind } from '../shared/chart';
import { price, signed, tone } from './format';
import { PriceChart, type ChartActions, type MenuAt, type Tool } from './pricechart';
import { Modal } from './settings';
import { call, compose, useAction, useApp, useFeed } from './store';

const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 18 18" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const dot = (x: number, y: number) => `M${x - 1.5} ${y}a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0`;
const TOOLS: [Tool, string, string][] = [
  ['trend', 'Trend line', `M5 13L13 5${dot(4, 14)}${dot(14, 4)}`],
  ['level', 'Horizontal level', `M2 9H7.5M10.5 9H16${dot(9, 9)}`],
  ['zone', 'Zone', 'M3 5H15V13H3Z'],
  ['channel', 'Channel: two clicks for the line, a third for its width', 'M3 10L13 3M5 15L15 8'],
  ['fib', 'Fibonacci: from the start of a move to its end', 'M3 3H15M3 7.5H15M3 10.5H15M3 15H15M4.5 15L13.5 3'],
  ['plan', 'Long or short plan, with stop and target', 'M3 3H15V9H3ZM3 9V15H15V9M9 7.5V4.8M7.8 6L9 4.8L10.2 6'],
  ['vertical', 'Time marker', `M9 2V7.5M9 10.5V16${dot(9, 9)}`],
  ['note', 'Note', 'M3 4H15V12H9L6 15V12H3Z'],
  ['measure', 'Measure', 'M3 12L12 3L15 6L6 15ZM6.5 8.5L8 10M9 6L10.5 7.5'],
];
const COMMON = ['1m', '5m', '15m', '1h', '4h', '1d'];
const TONES = [['accent', 'Yellow'], ['up', 'Green'], ['down', 'Red'], ['muted', 'Gray']] as const;
const NONE: Drawing[] = [];
const available = new Map<string, Promise<string[]>>();

function Menu({ label, wide, children }: { label: ReactNode; wide?: boolean; children: ReactNode }) {
  const id = useId();
  return <><button type="button" className="quiet" popoverTarget={id}>{label}</button><div id={id} popover="auto" className={`drop ${wide ? 'wide' : ''}`}>{children}</div></>;
}

function Indicators({ list, onChange }: { list: Indicator[]; onChange: (next: Indicator[]) => void }) {
  return (
    <>
      {list.map((i, n) => (
        <div key={n} className="bar row"><span className="grow">{INDICATORS[i.kind].name}</span>
          {INDICATORS[i.kind].period && <input className="num" type="number" min={2} max={400} aria-label={`${INDICATORS[i.kind].name} period`} key={i.period} defaultValue={i.period ?? INDICATORS[i.kind].period}
            onBlur={(e) => { const period = Number(e.target.value); if (period >= 2 && period !== i.period) onChange(list.map((x, k) => (k === n ? { ...x, period } : x))); }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />}
          <button type="button" className="icon" aria-label={`Remove ${indicatorName(i)}`} onClick={() => onChange(list.filter((_, k) => k !== n))}>×</button></div>
      ))}
      {list.length > 0 && <hr />}
      {(Object.keys(INDICATORS) as IndicatorKind[]).map((kind) => {
        const periods = kind === 'sma' || kind === 'ema' ? [20, 50, 100, 200] : [INDICATORS[kind].period];
        const next = periods.find((p) => !list.some((i) => i.kind === kind && i.period === p));
        const full = list.length >= 8 || (!list.some((i) => i.kind === kind) ? false : next === undefined || periods.length === 1);
        const first = list.some((i) => i.kind === kind) ? next : INDICATORS[kind].period;
        return <button key={kind} type="button" disabled={full} onClick={() => onChange([...list, first ? { kind, period: first } : { kind }])}><b>{INDICATORS[kind].name}</b><small>{INDICATORS[kind].about}</small></button>;
      })}
    </>
  );
}

/** What can be done with the drawing that is selected. */
function Selected({ d, alert, acting, onChange, onRemove, onAlert, onActing }: { d: Drawing; alert?: { id: string; action: string }; acting: boolean; onChange: (d: Drawing) => void; onRemove: () => void; onAlert: (prompt?: string) => Promise<unknown>; onActing: (on: boolean) => void }) {
  const [task, setTask] = useState('');
  const { run, error, busy } = useAction();
  const watchable = d.kind !== 'note';
  return (
    <div className="chart-selected" data-over>
      <div className="bar">
        <input key={d.id} aria-label="Label" placeholder={DRAWING_NAMES[d.kind]} defaultValue={d.label} maxLength={40} onBlur={(e) => { const label = e.target.value.trim(); if (label !== (d.label ?? '') && (label || d.kind !== 'note')) onChange({ ...d, label: label || undefined }); }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        {d.kind !== 'plan' && TONES.map(([t, name]) => <button key={t} type="button" className="tone" aria-label={name} title={name} aria-pressed={(d.tone ?? 'accent') === t} style={{ background: `var(--${t})` }} onClick={() => onChange({ ...d, tone: t })} />)}
        {watchable && (alert
          ? <button type="button" onClick={() => run(() => call('removeWatch', { id: alert.id }))} title="Remove it">{alert.action === 'wake' ? 'AI will act' : 'Alert is on'} ×</button>
          : <><button type="button" disabled={busy} onClick={() => run(() => onAlert())}>Alert me</button><button type="button" aria-expanded={acting} onClick={() => onActing(!acting)}>Let the AI act</button></>)}
        <button type="button" className="icon" aria-label="Delete drawing" onClick={onRemove}>×</button>
      </div>
      {acting && !alert && (
        <form onSubmit={(e) => { e.preventDefault(); void run(() => onAlert(task)).then((ok) => { if (ok) { onActing(false); setTask(''); } }); }}>
          <textarea autoFocus rows={2} value={task} aria-label="What the AI should do" placeholder={d.kind === 'vertical' ? 'What should the AI do at this time?' : 'What should the AI do when the price gets here? For example: buy $20 with a stop 1% below'} onChange={(e) => setTask(e.target.value)} />
          <div className="bar"><button className="primary" disabled={busy || !task.trim()}>Set it</button><small className="muted">It happens once, within your account limits.</small></div>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

export function Chart({ props, deskId, id, ticket }: { props: ChartProps; deskId: string; id: string; ticket: (preset: { side: 'buy' | 'sell'; price: number }) => ReactNode }) {
  const { exchange, symbol } = props;
  const { orders, accounts, desks, watches } = useApp();
  // Buttons answer at once. The engine's copy arrives a moment later and takes over.
  const [mine, setMine] = useState<Partial<ChartProps>>({});
  const saved = JSON.stringify(props);
  useEffect(() => setMine({}), [saved]);
  const { timeframe = '15m', style = 'candles', scale = 'normal', indicators = [], follow = false } = { ...props, ...mine };
  const set = (patch: Partial<ChartProps>) => {
    setMine((m) => ({ ...m, ...patch }));
    void call('setChart', { deskId, id, props: patch });
  };
  const live = useFeed<number[][]>(`candles|${exchange}|${symbol}|${timeframe}`);
  const ticker = useFeed<any>(`ticker|${exchange}|${symbol}`);
  const here = accounts.filter((a) => a.exchange === exchange).map((a) => a.id).join();
  const fills = useMemo(() => orders.filter((o) => o.symbol === symbol && o.filled > 0 && here.split(',').includes(o.account)), [orders, symbol, here]);
  const resting = useMemo(() => {
    const own = accounts.filter((a) => a.exchange === exchange);
    const all = [...own.flatMap((a) => a.openOrders), ...orders.filter((o) => own.some((a) => a.id === o.account))];
    return [...new Map(all.map((o) => [o.exchangeId ?? o.id, o])).values()].filter((o) => o.symbol === symbol && o.status === 'open');
  }, [orders, accounts, symbol, exchange]);

  const place = `${id}|${exchange}|${symbol}|${timeframe}`;
  const [old, setOld] = useState<{ place: string; rows: number[][]; end?: boolean }>({ place, rows: [] });
  const rows = useMemo(() => {
    if (!live?.length) return undefined;
    const back = old.place === place ? old.rows : [];
    // Join on what the older part already has, because the live part drops its oldest candles as it grows.
    return back.length ? [...new Map([...back, ...live].map((r) => [r[0], r])).values()].sort((a, b) => a[0] - b[0]) : live;
  }, [live, old, place]);
  const latest = useRef({ rows, old, place });
  latest.current = { rows, old, place };
  const loading = useRef<Promise<boolean> | undefined>(undefined);
  const older = useCallback((): Promise<boolean> => {
    const { rows: have, old: o, place: at } = latest.current;
    if (!have?.length || (o.place === at && o.end) || have.length > 6000) return Promise.resolve(false);
    loading.current ??= call('olderCandles', { exchange, symbol, timeframe, before: have[0][0] })
      .then((more: number[][]) => {
        if (latest.current.place !== at) return false;
        setOld({ place: at, rows: [...more, ...have], end: !more.length });
        return more.length > 0;
      }, () => false)
      .finally(() => { setTimeout(() => { loading.current = undefined; }, 300); });
    return loading.current!;
  }, [exchange, symbol, timeframe]);

  // The AI can move the chart to a stretch of time, which may need candles that are not loaded yet.
  const [go, setGo] = useState<ChartProps['focus']>();
  const wanted = props.focus && Date.now() - props.focus.at < 60_000 ? props.focus : undefined;
  const ready = Boolean(rows);
  useEffect(() => {
    if (!wanted || !ready) return;
    let on = true;
    void (async () => {
      for (let i = 0; on && i < 15 && latest.current.rows![0][0] > wanted.from; i++) {
        if (!(await older())) break;
        await new Promise((r) => setTimeout(r, 350));
      }
      if (on) setGo(wanted);
    })();
    return () => { on = false; };
  }, [wanted?.at, ready, place]);

  const stored = desks.find((d) => d.id === deskId)?.drawings?.[`${exchange}|${symbol}`] ?? NONE;
  const storedText = JSON.stringify(stored);
  const [drawings, setDrawings] = useState(stored);
  useEffect(() => setDrawings(JSON.parse(storedText)), [storedText]);
  const [selected, setSelected] = useState<string>();
  const [acting, setActing] = useState(false);
  const [tool, setTool] = useState<Tool>();
  const [magnet, setMagnet] = useState(false);
  const [menu, setMenu] = useState<MenuAt>();
  const [trade, setTrade] = useState<{ side: 'buy' | 'sell'; price: number }>();
  const actions = useRef<ChartActions>(null);
  const undo = useRef<{ id: string; before?: Drawing }[]>([]);
  const put = (drawing: Drawing) => {
    setDrawings((all) => (all.some((d) => d.id === drawing.id) ? all.map((d) => (d.id === drawing.id ? drawing : d)) : [...all, drawing]));
    return call('saveDrawing', { deskId, exchange, symbol, drawing });
  };
  const take = (which: string) => {
    setDrawings((all) => all.filter((d) => d.id !== which));
    setSelected(undefined);
    return call('removeDrawing', { deskId, exchange, symbol, id: which });
  };
  const remember = (which: string) => undo.current.push({ id: which, before: drawings.find((d) => d.id === which) });
  const save = (d: Drawing) => { remember(d.id); return put(d); };
  const remove = (which: string) => { remember(which); return take(which); };
  const back = () => { const step = undo.current.pop(); if (step) void (step.before ? put(step.before) : take(step.id)); };
  const chosen = drawings.find((d) => d.id === selected);
  const pick = (which?: string) => { setSelected(which); setActing(false); setMenu(undefined); };

  const view = useRef<any>(undefined);
  const report = (next: object) => {
    view.current = { ...view.current, ...next };
    if (view.current.from) void call('chartView', { deskId, id, view: view.current }).catch(() => {});
  };
  useEffect(() => report({ selected }), [selected]);

  const [frames, setFrames] = useState<string[]>(COMMON);
  useEffect(() => {
    let on = true;
    if (!available.has(exchange)) available.set(exchange, call('timeframes', { exchange }));
    available.get(exchange)!.then((all) => on && all.length && setFrames(all), () => available.delete(exchange));
    return () => { on = false; };
  }, [exchange]);
  const common = COMMON.filter((t) => frames.includes(t));
  const rest = frames.filter((t) => !common.includes(t)).sort((a, b) => timeframeMs(a) - timeframeMs(b));
  const alertAt = (at: number, prompt?: string) => call('chartAlert', { deskId, exchange, symbol, price: at, last: ticker?.last ?? rows?.at(-1)?.[4], prompt });
  const watch = watches.find((w) => w.deskId === deskId && w.condition.kind === 'drawing' && w.condition.drawing === selected);
  const { run, error } = useAction();
  const choose = (work: () => unknown) => () => { setMenu(undefined); void run(async () => { await work(); }); };

  return (
    <div className="column fill">
      <div className="bar chart-bar">
        <b className="num big">{price(ticker?.last)}</b>
        <span className={`num ${tone(ticker?.changePct)}`}>{ticker?.changePct !== undefined && signed(ticker.changePct, 2, '%')}</span>
        {resting.length > 0 && <span className="muted">{resting.length} open {resting.length === 1 ? 'order' : 'orders'}</span>}
        <span className="grow" />
        <div className="segments" role="group" aria-label="Candle size">
          {common.map((t) => <button key={t} aria-pressed={t === timeframe} onClick={() => set({ timeframe: t })}>{t}</button>)}
          {rest.length > 0 && <select aria-label="Other candle sizes" className={rest.includes(timeframe) ? 'on' : ''} value={rest.includes(timeframe) ? timeframe : ''} onChange={(e) => e.target.value && set({ timeframe: e.target.value })}><option value="">More</option>{rest.map((t) => <option key={t} value={t}>{t}</option>)}</select>}
        </div>
        <Menu label={`Indicators${indicators.length ? ` (${indicators.length})` : ''}`}><Indicators list={indicators} onChange={(next) => set({ indicators: next })} /></Menu>
        <Menu label="View" wide>
          <small>Chart type</small>
          <div className="segments wide" role="group" aria-label="Chart type">{(Object.keys(CHART_STYLES) as ChartStyle[]).map((s) => <button key={s} type="button" aria-pressed={s === style} onClick={() => set({ style: s })}>{CHART_STYLES[s]}</button>)}</div>
          <small>Price scale</small>
          <div className="segments wide" role="group" aria-label="Price scale">{([['normal', 'Normal'], ['log', 'Log'], ['percent', 'Percent']] as [ChartScale, string][]).map(([s, name]) => <button key={s} type="button" aria-pressed={s === scale} onClick={() => set({ scale: s })}>{name}</button>)}</div>
          <label className="check"><input type="checkbox" checked={follow} onChange={(e) => set({ follow: e.target.checked })} /><span>AI follows my drawing<small>It gets a turn 5 seconds after you draw or move something. Otherwise it sees your drawings with your next message.</small></span></label>
          {drawings.length > 0 && <button type="button" className="link" onClick={() => { undo.current = []; pick(); void call('clearDrawings', { deskId, exchange, symbol }); }}>Clear all {drawings.length} drawings</button>}
        </Menu>
      </div>
      <div className="grow chart-area">
        <div className="tools-rail" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
          <button type="button" title="Select and move (Esc)" aria-label="Select" aria-pressed={!tool} onClick={() => setTool(undefined)}><Icon d="M5 2.5V14L8 11.2L10 15.5L11.8 14.7L9.8 10.5H14Z" /></button>
          {TOOLS.map(([t, name, d]) => <button key={t} type="button" title={name} aria-label={name.split(':')[0]} aria-pressed={tool === t} onClick={() => { pick(); setTool(tool === t ? undefined : t); }}><Icon d={d} /></button>)}
          <button type="button" title="Magnet: snap to the open, high, low and close" aria-label="Magnet" aria-pressed={magnet} onClick={() => setMagnet(!magnet)}><Icon d="M4 3V9A5 5 0 0 0 14 9V3H11V9A2 2 0 0 1 7 9V3ZM4 5.5H7M11 5.5H14" /></button>
          <button type="button" title="Undo (Ctrl or Cmd Z)" aria-label="Undo drawing" onClick={back}><Icon d="M6 4L3 7L6 10M3 7H11A3.5 3.5 0 0 1 11 14H7" /></button>
        </div>
        <div className="grow relative">
          {rows ? <PriceChart key={place} place={place} rows={rows} style={style} scale={scale} indicators={indicators} fills={fills} resting={resting} drawings={drawings} selected={selected} tool={tool} magnet={magnet} go={go} actions={actions}
            onSelect={pick} onToolDone={() => setTool(undefined)} onSave={(d) => void run(() => save(d))} onRemove={(d) => void remove(d)} onUndo={back} onMenu={setMenu} onView={report} onOlder={() => void older()} /> : <p className="empty">Waiting for the first update…</p>}
          {chosen && !tool && <Selected d={chosen} alert={watch} acting={acting} onActing={setActing} onChange={(d) => void run(() => save(d))} onRemove={() => void remove(chosen.id)} onAlert={(prompt) => call('chartAlert', { deskId, exchange, symbol, drawing: chosen.id, prompt })} />}
          {rows && <div className="chart-zoom" data-over><button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => actions.current?.zoom(1.4)}>−</button><button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => actions.current?.zoom(0.7)}>+</button><button type="button" title="Back to the newest candles, with the price fitted" onClick={() => actions.current?.reset()}>Reset</button></div>}
          {menu && (
            <div className="chart-menu" data-over style={{ left: `min(${menu.x}px, calc(100% - 250px))`, top: `min(${menu.y}px, calc(100% - 210px))` }} onMouseLeave={() => setMenu(undefined)}>
              <b className="num">{price(menu.price)}</b>
              <button type="button" onClick={choose(() => alertAt(menu.price))}>Alert me at this price</button>
              <button type="button" onClick={choose(async () => { const d: Drawing = { id: `draw_${crypto.randomUUID().slice(0, 13)}`, by: 'user', kind: 'level', price: menu.price }; await save(d); setSelected(d.id); setActing(true); })}>Let the AI act at this price</button>
              {accounts.some((a) => a.exchange === exchange) && <button type="button" onClick={choose(() => setTrade({ side: menu.price <= (ticker?.last ?? menu.price) ? 'buy' : 'sell', price: menu.price }))}>Buy or sell at this price</button>}
              <button type="button" onClick={choose(() => compose(`On the ${symbol} chart, at ${Number(menu.price.toPrecision(6))} on ${new Date(menu.time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}: `))}>Ask the AI about this spot</button>
            </div>
          )}
          {error && <p className="error chart-error">{error}</p>}
        </div>
      </div>
      {trade && <Modal label="Place an order" onClose={() => setTrade(undefined)}><div className="confirm"><div className="bar"><h2 className="grow">Trade {symbol}</h2><button type="button" className="icon" aria-label="Close" onClick={() => setTrade(undefined)}>×</button></div>{ticket(trade)}</div></Modal>}
    </div>
  );
}
