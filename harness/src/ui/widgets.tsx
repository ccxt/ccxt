import { isOpen, reach } from '../shared/access';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SideWidget as SideSpec } from '../shared/custom';
import type { AccountView, OrderSupport, StrategyView, WidgetSpec } from '../shared/types';
import type { FeedItem } from '../shared/feed';
import { describeOrder, kindName } from '../shared/order';
import { Chart } from './chartwidget';
import { LineChart, type Line } from './charts';
import { ago, amount, clock, decimals, Markdown, price, signed, tone, usd, venue, words } from './format';
import { Journal } from './journal';
import { Recordings, Replay } from './recordings';
import { call, listen, onMetric, useAction, useApp, useFeed, usePoll } from './store';
import { lookVars, useTheme } from './theme';

type Props = { props: Record<string, any>; deskId: string; id?: string };

const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
const Waiting = ({ error }: { error?: string }) => <Empty>{error ?? 'Waiting for the first update…'}</Empty>;
const Tag = ({ env }: { env: string }) => <span className={`tag ${env === 'live' ? 'live' : ''}`}>{env === 'live' ? 'Real money' : env === 'paper' ? 'Paper' : env === 'demo' ? 'Demo' : 'Testnet'}</span>;

function Book({ props }: Props) {
  const book = useFeed<any>(`book|${props.exchange}|${props.symbol}`);
  const el = useRef<HTMLDivElement>(null);
  const [depth, setDepth] = useState(8);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setDepth(Math.max(3, Math.floor((e.contentRect.height - 30) / 2 / 19))));
    if (el.current) watch.observe(el.current);
    return () => watch.disconnect();
  }, []);
  const side = (levels: number[][] = []) => {
    let sum = 0;
    return levels.slice(0, depth).map(([p, a]) => ({ p, a, sum: (sum += a) }));
  };
  const [bids, asks] = [side(book?.bids), side(book?.asks)];
  const most = Math.max(bids.at(-1)?.sum ?? 0, asks.at(-1)?.sum ?? 0) || 1;
  const digits = decimals([...bids, ...asks].map((l) => l.p));
  const row = (l: any, kind: string) => (
    <div className="level num" key={l.p}><i className={kind} style={{ width: `${(l.sum / most) * 100}%` }} /><span className={kind}>{price(l.p, digits)}</span><span>{amount(l.a)}</span></div>
  );
  return (
    <div ref={el} className="fill book">
      {!book ? <Waiting /> : (
        <>
          <div className="asks">{[...asks].reverse().map((l) => row(l, 'down'))}</div>
          <div className="spread num">{price(bids[0]?.p, digits)}<small>spread {(((asks[0]?.p ?? 0) / (bids[0]?.p || 1) - 1) * 10_000).toFixed(2)} bps</small></div>
          <div>{bids.map((l) => row(l, 'up'))}</div>
        </>
      )}
    </div>
  );
}

function WatchRow({ exchange, symbol }: { exchange: string; symbol: string }) {
  const t = useFeed<any>(`ticker|${exchange}|${symbol}`);
  const last = useRef<number | undefined>(undefined);
  const [flash, setFlash] = useState('');
  useEffect(() => {
    if (t?.last === undefined) return;
    if (last.current !== undefined && last.current !== t.last) setFlash(t.last > last.current ? 'up' : 'down');
    last.current = t.last;
    const timer = setTimeout(() => setFlash(''), 500);
    return () => clearTimeout(timer);
  }, [t?.last]);
  return (
    <tr>
      <td>{symbol}<small>{venue(exchange)}</small></td>
      <td className={`num ${flash}`}>{price(t?.last)}</td>
      <td className={`num ${tone(t?.changePct)}`}>{t?.changePct === undefined ? '–' : signed(t.changePct, 2, '%')}</td>
      <td className="num muted">{t?.volumeUsd ? amount(t.volumeUsd) : '–'}</td>
    </tr>
  );
}
const Watchlist = ({ props }: Props) => (
  <table><thead><tr><th>Market</th><th className="num">Last</th><th className="num">24 h</th><th className="num">Volume</th></tr></thead>
    <tbody>{(props.markets ?? []).map((m: any) => <WatchRow key={m.exchange + m.symbol} {...m} />)}</tbody></table>
);

function Arbitrage({ props }: Props) {
  const symbols = props.symbols ?? ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'];
  const exchanges = props.exchanges ?? ['okx', 'kucoin'];
  const { value, error } = usePoll<any[]>('arbitrage', { symbols, exchanges, sizeUsd: props.sizeUsd ?? 1000 }, 2000);
  if (!value) return <Waiting error={error} />;
  const rows = [...value].sort((a, b) => (b.best?.netBps ?? -1e9) - (a.best?.netBps ?? -1e9));
  const scale = Math.max(10, ...rows.map((r) => Math.abs(r.best?.netBps ?? 0)));
  return (
    <>
      <table>
        <thead><tr><th>Market</th><th>Buy</th><th>Sell</th><th className="num">Gap</th><th className="num">Fees</th><th className="num">Net after fees</th></tr></thead>
        <tbody>
          {rows.map((r) => r.best ? (
            <tr key={r.symbol} className={r.best.netBps > 0 ? 'edge' : ''}>
              <td><b>{r.symbol}</b></td>
              <td>{venue(r.best.buy)}<small className="num">{price(r.best.ask)}</small></td>
              <td>{venue(r.best.sell)}<small className="num">{price(r.best.bid)}</small></td>
              <td className="num">{signed(r.best.grossBps, 1)}</td>
              <td className="num muted">{signed(-r.best.feesBps, 1)}</td>
              <td className="num net">
                <span className="diverge" aria-hidden><i className={tone(r.best.netBps)} style={r.best.netBps > 0 ? { left: '50%', width: `${(r.best.netBps / scale) * 50}%` } : { right: '50%', width: `${(-r.best.netBps / scale) * 50}%` }} /></span>
                <b className={tone(r.best.netBps)}>{signed(r.best.netBps, 1)}</b>
              </td>
            </tr>
          ) : <tr key={r.symbol}><td><b>{r.symbol}</b></td><td colSpan={5} className="muted">{r.venues.find((v: any) => v.error)?.error ?? 'No two exchanges have a fresh book'}</td></tr>)}
        </tbody>
      </table>
      <p className="foot">In basis points (100 bps = 1%) for {usd(props.sizeUsd ?? 1000, 0)} through the book, checked every 2 s on {exchanges.map(venue).join(', ')}.</p>
    </>
  );
}

function Compare({ props }: Props) {
  const { value, error } = usePoll<any>('compare', { markets: props.markets, timeframe: props.timeframe }, 60_000);
  const lines = useMemo<Line[]>(() => (value?.series ?? []).map((s: any, i: number) => ({ label: `${s.label} ${signed(s.changePct, 1, '%')}`, color: `--s${i + 1}`, points: s.points })), [value]);
  if (!value) return <Waiting error={error} />;
  return (
    <div className="column fill">
      <div className="pairs">{value.pairs.map((p: any) => <p key={p.label}><b className="num big">{signed(p.correlation, 2)}</b> <span>{p.label} and {p.against}: {p.reading}{p.lead && `. ${p.lead}`}</span></p>)}</div>
      {value.warnings.map((w: string) => <p key={w} className="warn pairs">{w}</p>)}
      <div className="grow"><LineChart lines={lines} format={(v) => v.toFixed(1)} /></div>
      <p className="foot pairs">Start of the period = 100. Correlation of {value.bars - 1} moves of {props.timeframe ?? '1h'}: 0 is unrelated, 1 is identical.</p>
    </div>
  );
}

function Funding({ props }: Props) {
  const exchanges: string[] = props.exchanges ?? ['okx', 'kucoin'];
  const symbols: string[] = props.symbols ?? ['BTC/USDT:USDT', 'ETH/USDT:USDT'];
  const { value, error } = usePoll<any[]>('funding', { exchanges, symbols }, 60_000);
  if (!value) return <Waiting error={error} />;
  const at = (e: string, s: string) => value.find((r) => r.exchange === e && r.symbol === s);
  const most = Math.max(5, ...value.map((r) => Math.abs(r.annualPct ?? 0)));
  return (
    <>
      <table className="heat">
        <thead><tr><th>Perpetual</th>{exchanges.map((e) => <th key={e} className="num">{venue(e)}</th>)}<th className="num">Spread</th></tr></thead>
        <tbody>{symbols.map((s) => {
          const all = exchanges.map((e) => at(e, s)?.annualPct).filter((v): v is number => v !== undefined);
          return (
            <tr key={s}><td><b>{s.split('/')[0]}</b></td>
              {exchanges.map((e) => {
                const r = at(e, s);
                return <td key={e} className="num" title={r?.error ?? `${(r?.rate * 100).toFixed(4)}% every ${r?.hours} h`} style={r?.annualPct !== undefined ? { background: `color-mix(in srgb, var(${r.annualPct >= 0 ? '--up' : '--down'}) ${Math.round((Math.abs(r.annualPct) / most) * 34)}%, transparent)` } : undefined}>{r?.annualPct === undefined ? '–' : signed(r.annualPct, 1, '%')}</td>;
              })}
              <td className="num">{all.length > 1 ? `${(Math.max(...all) - Math.min(...all)).toFixed(1)}%` : '–'}</td></tr>
          );
        })}</tbody>
      </table>
      <p className="foot">Yearly rate at the current funding. Longs pay shorts when positive.</p>
    </>
  );
}

function Account({ a }: { a: AccountView }) {
  const day = a.dayStartUsd ? a.equityUsd - a.dayStartUsd : 0;
  const held = a.balances.filter((b) => b.usd >= 0.01 || b.total > 0).sort((x, y) => y.usd - x.usd);
  return (
    <section className="account">
      <header><b>{a.name}</b><Tag env={a.env} /><span className="grow" /><b className="num">{usd(a.equityUsd)}</b><span className={`num ${tone(day)}`}>{signed(day)}</span></header>
      {a.error && <p className="error">{a.error}</p>}
      {held.length > 0 && <div className="split" aria-hidden>{held.map((b, i) => <i key={b.asset} style={{ flexGrow: Math.max(b.usd, 0), background: `var(--s${(i % 4) + 1})` }} />)}</div>}
      <table><tbody>
        {held.slice(0, 8).map((b) => <tr key={b.asset}><td>{b.asset}</td><td className="num">{amount(b.total)}</td><td className="num muted">{usd(b.usd)}</td></tr>)}
        {a.positions.map((p) => <tr key={p.symbol}><td>{p.symbol.split(':')[0]}<small>{p.amount > 0 ? 'long' : 'short'} from {price(p.entry)}</small></td><td className="num">{amount(p.amount)}</td><td className={`num ${tone(p.unrealizedUsd)}`}>{signed(p.unrealizedUsd)}</td></tr>)}
      </tbody></table>
    </section>
  );
}
const Portfolio = () => <>{useApp().accounts.map((a) => <Account key={a.id} a={a} />)}</>;

function Orders() {
  const { orders, accounts } = useApp();
  const { run, error } = useAction();
  if (!orders.length) return <Empty>No orders yet.</Empty>;
  return (
    <>
      {error && <p className="error">{error}</p>}
      <table>
        <thead><tr><th>Time</th><th>Order</th><th className="num">Price</th><th className="num">Value</th><th>Status</th><th>Placed by</th></tr></thead>
        <tbody>{[...orders].reverse().slice(0, 100).map((o) => (
          <tr key={o.id} title={[describeOrder(o), o.reason].filter(Boolean).join('. ')}>
            <td className="num muted">{clock(o.time)}</td>
            <td><span className={o.side === 'buy' ? 'up' : 'down'}>{o.side === 'buy' ? 'Buy' : 'Sell'}</span> <span className="num">{amount(o.amount)}</span> {o.symbol}<small>{kindName(o)}, {accounts.find((a) => a.id === o.account)?.name ?? o.account}</small></td>
            <td className="num">{price(o.average ?? o.price ?? o.triggerPrice ?? o.stopLossPrice ?? o.takeProfitPrice)}</td>
            <td className="num">{usd(o.valueUsd)}</td>
            <td title={o.error}>{o.status === 'open' ? <button className="link" onClick={() => run(() => call('cancelOrder', { id: o.id }))}>Cancel</button> : <span className={o.status === 'rejected' ? 'down' : 'muted'}>{o.status}</span>}</td>
            <td className="muted">{o.source}</td>
          </tr>
        ))}</tbody>
      </table>
    </>
  );
}

function Equity() {
  const { equity } = useApp();
  const lines = useMemo<Line[]>(() => [{ label: 'Total', color: '--accent', points: equity }], [equity]);
  return equity.length < 2 ? <Empty>The curve starts after two minutes of recording.</Empty> : <LineChart area lines={lines} format={(v) => usd(v)} />;
}

function Strategy({ props }: Props) {
  const s = useApp().strategies.find((x) => x.id === props.id);
  const { run, error, busy } = useAction();
  const [code, setCode] = useState(false);
  if (!s) return <Empty>This strategy was removed.</Empty>;
  return (
    <>
      <div className="bar">
        <span className={`state ${s.status}`}>{s.status === 'running' ? 'Running' : s.status === 'error' ? 'Failed' : 'Stopped'}</span>
        <span className="grow" />
        <button className="link" onClick={() => setCode(!code)}>{code ? 'Hide code' : 'Code'}</button>
        <button disabled={busy} onClick={() => run(() => call(s.status === 'running' ? 'strategyStop' : 'strategyStart', { id: s.id }))}>{s.status === 'running' ? 'Stop' : 'Start'}</button>
      </div>
      {(error || s.error) && <p className="error">{error ?? s.error}</p>}
      {code ? <pre>{s.code}</pre> : (
        <>
          <p className="muted">{s.description} <span className="num">Checked {s.ticks} times, placed {s.orders} orders.</span></p>
          <Metrics s={s} />
          {s.backtest && <Backtest s={s} />}
          {s.inputs.some((i) => i.kind === 'candles') && s.accounts.length > 0 && <Stress s={s} />}
          {s.replay && <Replay r={s.replay} version={s.version} />}
          <div className="log num">{[...s.log].reverse().slice(0, 60).map((l, i) => <div key={i}><time>{clock(l.time)}</time>{l.text}</div>)}</div>
        </>
      )}
    </>
  );
}
const Metrics = ({ s }: { s: StrategyView }) => (
  <dl className="metrics">{Object.entries(s.metrics).map(([k, v]) => <div key={k}><dt>{words(k)}</dt><dd className="num">{typeof v === 'number' ? Number(v.toPrecision(6)).toLocaleString('en-US') : String(v)}</dd></div>)}</dl>
);
function Backtest({ s }: { s: StrategyView }) {
  const b = s.backtest!;
  return (
    <section className="backtest">
      <h4>Backtest, {b.bars} candles of {b.timeframe}{b.version !== s.version && ' (an older version of the code)'}</h4>
      <table><thead><tr><th /><th className="num">Return</th><th className="num">Holding</th><th className="num">Worst drop</th><th className="num">Trades</th></tr></thead><tbody>
        {([['All', b.full], ['Last 30%', b.outOfSample]] as const).map(([name, r]) => <tr key={name}><td>{name}</td><td className={`num ${tone(r.returnPct)}`}>{signed(r.returnPct, 1, '%')}</td><td className="num">{signed(r.holdPct, 1, '%')}</td><td className="num">{r.maxDrawdownPct.toFixed(1)}%</td><td className="num">{r.trades}</td></tr>)}
      </tbody></table>
      {b.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
    </section>
  );
}

const VERDICTS = { holds: 'Passed', weak: 'Weak spots', luck: 'Could be luck', unclear: 'Cannot tell yet', lost: 'Lost money' };
/** One press: was the good backtest more than luck? */
function Stress({ s }: { s: StrategyView }) {
  const { run, error, busy } = useAction();
  const r = s.stress;
  return (
    <section className="backtest">
      <div className="bar"><h4 className="grow">Was it luck?{r && r.version !== s.version && ' (an older version of the code)'}</h4><button disabled={busy} onClick={() => run(() => call('strategyStress', { id: s.id }))}>{busy ? 'Testing…' : r ? 'Test again' : 'Stress test'}</button></div>
      {!r && !busy && <p className="muted">Runs it again with random timing, higher costs, nearby settings and an earlier period.</p>}
      {error && <p className="error">{error}</p>}
      {r && (
        <>
          <p className={`verdict ${r.verdict}`}><b>{VERDICTS[r.verdict]}.</b> {r.headline}</p>
          <ul className="checks">{r.checks.map((c) => <li key={c.name}><span className={c.ok ? 'up' : c.ok === false ? 'down' : 'muted'} aria-label={c.ok ? 'passed' : c.ok === false ? 'failed' : 'for information'}>{c.ok ? '✓' : c.ok === false ? '✗' : '–'}</span><div><b>{c.name}</b><p>{c.text}</p></div></li>)}</ul>
          {r.notes.map((n) => <p key={n} className="warn">{n}</p>)}
          <p className="foot">Tested {ago(r.time) === 'now' ? 'just now' : `${ago(r.time)} ago`} on {new Date(r.from).toLocaleDateString()} to {new Date(r.to).toLocaleDateString()}. Past results do not promise future ones.</p>
        </>
      )}
    </section>
  );
}

function Metric({ props }: Props) {
  const [rows, setRows] = useState<[number, Record<string, number>][]>([]);
  useEffect(() => {
    let live = true;
    setRows([]);
    void call('metricHistory', { id: props.strategy }).then((h) => live && setRows(h));
    const stop = onMetric(props.strategy, (values, time) => setRows((r) => [...r, [time, values] as [number, Record<string, number>]].slice(-5000)));
    return () => {
      live = false;
      stop();
    };
  }, [props.strategy]);
  const names = (props.keys?.length ? props.keys : Object.keys(rows.at(-1)?.[1] ?? {})).slice(0, 4) as string[];
  const lines = useMemo<Line[]>(() => names.map((k, i) => ({ label: words(k), color: `--s${i + 1}`, points: rows.filter((r) => k in r[1]).map((r) => [r[0], r[1][k]]) })), [rows, names.join()]);
  return rows.length < 2 ? <Empty>Draws once the strategy has run twice.</Empty> : <LineChart lines={lines} />;
}

function NewsList({ props }: Props) {
  const words = String(props.query ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean);
  const items = useApp().news.filter((n) => !words.length || words.some((w) => `${n.title} ${n.summary}`.toLowerCase().includes(w)));
  if (!items.length) return <Empty>{words.length ? `No recent headline mentions ${words.join(' or ')}.` : 'Loading headlines…'}</Empty>;
  return <ul className="news">{items.slice(0, 40).map((n) => <li key={n.id}><a href={/^https:/.test(n.url) ? n.url : undefined} target="_blank" rel="noreferrer">{n.title}</a><small>{n.source}, {ago(n.time)}</small></li>)}</ul>;
}

/** Rows from an MCP tool. Everything in them was written by strangers, so they are shown as plain text. */
function Feed({ props }: Props) {
  const { mcp } = useApp();
  const ready = mcp.some((m) => m.status === 'ready' && (m.id === props.server || m.name.toLowerCase() === String(props.server).toLowerCase()));
  const minutes = Math.max(1, Number(props.minutes) || 2);
  // The key makes it ask again as soon as the server connects after a start.
  return <FeedRows key={String(ready)} props={props} minutes={minutes} ready={ready} />;
}
function FeedRows({ props, minutes, ready }: { props: Record<string, any>; minutes: number; ready: boolean }) {
  const { value, error } = usePoll<{ time: number; items: FeedItem[] }>('feed', { server: props.server, tool: props.tool, arguments: props.arguments }, ready ? minutes * 60_000 : 5_000);
  const seen = useRef<Set<string>>(undefined);
  const fresh = useMemo(() => {
    if (!value) return new Set<string>();
    const next = seen.current ? value.items.filter((i) => !seen.current!.has(i.id)).map((i) => i.id) : [];
    seen.current = new Set([...(seen.current ?? []), ...value.items.map((i) => i.id)]);
    return new Set(next);
  }, [value]);
  if (!value) return <Waiting error={ready ? error : `Connecting to ${props.server}…`} />;
  return (
    <div className="column">
      <ul className="news">{value.items.map((n) => <li key={n.id} className={`${n.tone ?? ''} ${fresh.has(n.id) ? 'fresh' : ''}`}><a href={n.url} target="_blank" rel="noreferrer" title={n.summary}>{n.title}</a><small>{[n.source, n.time && ago(n.time)].filter(Boolean).join(', ')}{n.tone && <span className={n.tone}> {n.tone === 'up' ? 'Bullish' : 'Bearish'}</span>}</small></li>)}</ul>
      {!value.items.length && <Empty>Nothing to show right now.</Empty>}
      <p className="foot">From {props.server} through MCP. {error ? `Last try failed: ${error}` : `Checked ${ago(value.time)}, every ${minutes} min`}</p>
    </div>
  );
}

type TicketKind = 'market' | 'limit' | 'trigger' | 'stopLoss' | 'takeProfit' | 'trailing';
const ORDER_KINDS: [TicketKind, string, (s?: OrderSupport) => boolean | undefined][] = [
  ['market', 'Market', () => true], ['limit', 'Limit', () => true], ['trigger', 'Trigger', (s) => s?.trigger],
  ['stopLoss', 'Stop loss', (s) => s?.stopLoss], ['takeProfit', 'Take profit', (s) => s?.takeProfit], ['trailing', 'Trailing', (s) => s?.trailing],
];

function Ticket({ props }: Props) {
  const { accounts } = useApp();
  const fits = accounts.filter((a) => a.exchange === props.exchange);
  const [account, setAccount] = useState(props.account ?? '');
  const chosen = fits.find((a) => a.id === account || a.name === account) ?? fits[0];
  const [side, setSide] = useState<'buy' | 'sell'>(props.side ?? 'buy');
  const [kind, setKind] = useState<TicketKind>(props.price ? 'limit' : 'market');
  const [f, setF] = useState<Record<string, string>>(props.price ? { price: String(Number(Number(props.price).toPrecision(6))) } : {});
  const [reduceOnly, setReduceOnly] = useState(false);
  const [postOnly, setPostOnly] = useState(false);
  const [done, setDone] = useState<string>();
  const [support, setSupport] = useState<OrderSupport>();
  const { run, error, busy } = useAction();
  const t = useFeed<any>(`ticker|${props.exchange}|${props.symbol}`);
  useEffect(() => {
    let live = true;
    setSupport(undefined);
    void call('support', { exchange: props.exchange, symbol: props.symbol }).then((s) => live && setSupport(s), () => {});
    return () => { live = false; };
  }, [props.exchange, props.symbol]);
  const base = String(props.symbol).split('/')[0];
  if (!chosen) return <Empty>No account trades on {venue(props.exchange)}. Add one in Settings.</Empty>;
  const v = (k: string) => (f[k]?.trim() ? Number(f[k]) : undefined);
  const contract = Boolean(support && ['swap', 'future', 'option'].includes(support.market));
  const leveraged = Boolean(support?.leverage);
  const waits = !['market', 'limit'].includes(kind);
  const limit = kind === 'limit' || (waits && f.price?.trim());
  const field = (key: string, label: string, placeholder?: string, required = false) => <label>{label}<input className="num" inputMode="decimal" required={required} value={f[key] ?? ''} placeholder={placeholder} onChange={(e) => setF({ ...f, [key]: e.target.value })} /></label>;
  const at = v('price') ?? v('at') ?? t?.last ?? 0;
  const units = (v('size') ?? 0) * (support?.contractSize ?? 1);
  const cost = support?.market === 'option' ? 0 : support?.inverse ? units : units * at;
  const pick = (k: TicketKind) => { setKind(k); if (k === 'stopLoss' || k === 'takeProfit' || k === 'trailing') setSide('sell'); };
  const intent = () => ({
    account: chosen.id, symbol: props.symbol, side, type: limit ? 'limit' : 'market', amount: v('size'), price: limit ? v('price') : undefined,
    ...(kind === 'trigger' && { triggerPrice: v('at') }), ...(kind === 'stopLoss' && { stopLossPrice: v('at') }), ...(kind === 'takeProfit' && { takeProfitPrice: v('at') }), ...(kind === 'trailing' && { trailingPercent: v('trail'), trailingTriggerPrice: v('from') }),
    ...(!waits && support?.attached && { stopLoss: v('sl') && { triggerPrice: v('sl') }, takeProfit: v('tp') && { triggerPrice: v('tp') } }),
    ...(kind === 'limit' && f.tif && { timeInForce: f.tif }), ...(kind === 'limit' && !f.tif && postOnly && { postOnly }), ...(kind === 'limit' && support?.iceberg && { icebergAmount: v('iceberg') }),
    ...(contract && reduceOnly && { reduceOnly }), ...(leveraged && { leverage: v('leverage'), marginMode: f.margin || undefined }),
  });
  return (
    <form className="ticket" onSubmit={(e) => {
      e.preventDefault();
      setDone(undefined);
      void run(async () => {
        const [r] = await call('order', { intent: intent() });
        if (r.status === 'rejected') throw new Error(r.error ?? 'Rejected');
        setDone(r.status === 'filled' ? `Filled at ${price(r.average)}` : r.status === 'canceled' ? 'It could not fill, so it was canceled' : waits ? 'Waiting for the price' : 'Resting in the book');
      });
    }}>
      <div className="segments wide" role="group" aria-label="Side"><button type="button" aria-pressed={side === 'buy'} className="up" onClick={() => setSide('buy')}>Buy</button><button type="button" aria-pressed={side === 'sell'} className="down" onClick={() => setSide('sell')}>Sell</button></div>
      <div className="segments wide wrap" role="group" aria-label="Order type">{ORDER_KINDS.filter(([, , ok]) => ok(support)).map(([k, label]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => pick(k)}>{label}</button>)}</div>
      {fits.length > 1 && <label>Account<select value={chosen.id} onChange={(e) => setAccount(e.target.value)}>{fits.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
      {field('size', contract ? `Amount, contracts${support?.contractSize ? ` of ${support.contractSize} ${support.inverse ? 'USD' : base}` : ''}` : `Amount, ${base}`, undefined, true)}
      {['trigger', 'stopLoss', 'takeProfit'].includes(kind) && field('at', kind === 'trigger' ? 'When the price reaches' : kind === 'stopLoss' ? 'Stop at' : 'Take profit at', price(t?.last), true)}
      {kind === 'trailing' && <div className="pair">{field('trail', 'Distance, %', '2', true)}{field('from', 'Start from', 'now')}</div>}
      {kind !== 'market' && kind !== 'trailing' && field('price', kind === 'limit' ? 'Price' : 'Limit price, if any', kind === 'limit' ? price(t?.last) : 'market', kind === 'limit')}
      {!waits && support?.attached && <div className="pair">{field('sl', 'Stop loss', 'none')}{field('tp', 'Take profit', 'none')}</div>}
      {leveraged && <div className="pair">{field('leverage', 'Leverage', 'unchanged')}<label>Margin<select value={f.margin ?? ''} onChange={(e) => setF({ ...f, margin: e.target.value })}><option value="">Default</option><option value="cross">Cross</option><option value="isolated">Isolated</option></select></label></div>}
      {kind === 'limit' && (
        <div className="pair">
          <label>Good for<select value={f.tif ?? ''} onChange={(e) => setF({ ...f, tif: e.target.value })}><option value="">Until canceled</option>{support?.timeInForce.includes('IOC') && <option value="IOC">Now, cancel the rest</option>}{support?.timeInForce.includes('FOK') && <option value="FOK">Now, all or nothing</option>}</select></label>
          {support?.iceberg && chosen.env !== 'paper' && field('iceberg', 'Show only', 'all')}
        </div>
      )}
      {(contract || kind === 'limit') && <div className="bar">{contract && <label className="check"><input type="checkbox" checked={reduceOnly} onChange={(e) => setReduceOnly(e.target.checked)} />Reduce only</label>}{kind === 'limit' && !f.tif && <label className="check"><input type="checkbox" checked={postOnly} onChange={(e) => setPostOnly(e.target.checked)} />Maker only</label>}</div>}
      <button className="primary" disabled={busy || !((v('size') ?? 0) > 0)}>{side === 'buy' ? 'Buy' : 'Sell'} {base}{cost > 0 && ` for about ${usd(cost)}`}</button>
      <p className="foot"><Tag env={chosen.env} /> {chosen.name}{support?.expiry && <>, expires {new Date(support.expiry).toLocaleDateString()}</>}</p>
      {error && <p className="error">{error}</p>}
      {done && <p className="up">{done}</p>}
    </form>
  );
}

function PredictionRow({ exchange, o }: { exchange: string; o: any }) {
  const book = useFeed<any>(`book|${exchange}|${o.outcome}`);
  const [bid, ask] = [book?.bids[0]?.[0], book?.asks[0]?.[0]];
  const mid = bid !== undefined && ask !== undefined ? (bid + ask) / 2 : bid ?? ask;
  return (
    <div className="odds"><span>{o.label}</span><b className="num">{mid === undefined ? '–' : `${(mid * 100).toFixed(1)}%`}</b><div className="track"><i style={{ width: `${(mid ?? 0) * 100}%` }} /></div><small className="num">buy {price(ask)}, sell {price(bid)}</small></div>
  );
}
const Prediction = ({ props }: Props) => <>{props.title && <h4>{props.title}</h4>}{(props.outcomes ?? []).map((o: any) => <PredictionRow key={o.outcome} exchange={props.exchange} o={o} />)}</>;

function Watches({ deskId }: Props) {
  const list = useApp().watches.filter((w) => w.deskId === deskId);
  if (!list.length) return <Empty>Nothing is being watched. Ask for something like “tell me when BTC drops 3% in an hour”.</Empty>;
  const say = (c: any) => ({ drawing: `${c.symbol} reaches a drawing on its chart`, price: `${c.symbol} ${c.op} ${c.value}`, move: `${c.symbol} moves ${c.pct}% in ${c.minutes} min`, every: `every ${c.minutes} min`, daily: `daily at ${c.time}`, news: `news: ${c.keywords?.join(', ')}`, mcp: `${c.server}: ${c.event}` })[c.kind as string];
  return <table><tbody>{list.map((w) => <tr key={w.id}><td>{w.name}<small>{say(w.condition)}</small>{w.error && <small className="down">{w.error}</small>}</td><td className="muted">{w.action === 'wake' ? 'wakes the AI' : 'tells you'}{w.lastFired && <small>last {ago(w.lastFired)}</small>}</td><td className="num"><button className="link" onClick={() => void call('removeWatch', { id: w.id })}>Remove</button></td></tr>)}</tbody></table>;
}

/** Hosts AI-written HTML. The frame has no Node and no way into the app but these messages. Without allowed sites it has no origin and no network either. */
function Panel({ props, deskId }: Props) {
  const { panels, settings } = useApp();
  const panel = panels.find((p) => p.id === props.id);
  const web = reach(settings.panelAccess, panel);
  // A change of what it may reach loads it again, under the new rules.
  const rules = web.all ? 'all' : web.sites.join(' ');
  const frame = useRef<HTMLIFrameElement>(null);
  const [problem, setProblem] = useState<string>();
  const theme = useTheme();
  const version = panel?.version;
  useEffect(() => {
    setProblem(undefined);
    const stops: (() => void)[] = [];
    const seen = new Set<string>();
    const send = (m: unknown) => frame.current?.contentWindow?.postMessage(m, '*');
    const receive = async (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = e.data ?? {};
      if (m.type === 'ready') send({ type: 'theme', theme: document.documentElement.dataset.theme, vars: lookVars() });
      if (m.type === 'error') setProblem(String(m.text).slice(0, 200));
      if (m.type === 'subscribe' && typeof m.topic === 'string' && !seen.has(m.topic) && seen.size < 40) {
        seen.add(m.topic);
        stops.push(listen(m.topic, (value) => send({ type: 'data', topic: m.topic, value })));
      }
      if (m.type === 'metric' && typeof m.id === 'string' && stops.length < 60) stops.push(onMetric(m.id, (values, time) => send({ type: 'metric', id: m.id, values, time })));
      if (m.type === 'call') {
        try {
          send({ type: 'result', id: m.id, result: await window.harness.panel(deskId, String(m.method), m.args) });
        } catch (err: any) {
          send({ type: 'result', id: m.id, error: String(err.message).replace(/^Error invoking remote method 'panel': (Error: )?/, '') });
        }
      }
    };
    addEventListener('message', receive);
    return () => {
      removeEventListener('message', receive);
      stops.forEach((s) => s());
    };
  }, [props.id, version, deskId, rules]);
  useEffect(() => frame.current?.contentWindow?.postMessage({ type: 'theme', theme: document.documentElement.dataset.theme, vars: lookVars() }, '*'), [theme]);
  if (!panel) return <Empty>This panel was removed.</Empty>;
  return (
    <div className="column fill">
      <iframe ref={frame} key={`${version} ${rules}`} className="grow" title={panel.title} sandbox={isOpen(web) ? 'allow-scripts allow-same-origin allow-forms' : 'allow-scripts'} allow={isOpen(web) ? 'autoplay; encrypted-media' : undefined} src={`panel://${panel.id}/?v=${version}`} />
      {problem && <p className="error">{problem} <button className="link" onClick={() => void call('chat', { deskId, text: `The panel "${panel.title}" (${panel.id}) shows this error: ${problem}. Please fix it.` })}>Ask the AI to fix it</button></p>}
    </div>
  );
}

const Note = ({ props }: Props) => <Markdown text={String(props.markdown ?? '')} />;

const KINDS: Record<string, { view: (p: Props) => ReactNode; title: (p: any) => string; flush?: boolean }> = {
  chart: { view: ({ props, deskId, id }) => <Chart props={props as any} deskId={deskId} id={id!} ticket={(preset) => <Ticket props={{ exchange: props.exchange, symbol: props.symbol, ...preset }} deskId={deskId} />} />, title: (p) => `${p.symbol}, ${venue(p.exchange)}`, flush: true },
  book: { view: Book, title: (p) => `Order book, ${venue(p.exchange)}`, flush: true },
  watchlist: { view: Watchlist, title: () => 'Watchlist' },
  arbitrage: { view: Arbitrage, title: () => 'Arbitrage between exchanges' },
  funding: { view: Funding, title: () => 'Funding rates' },
  portfolio: { view: Portfolio, title: () => 'Portfolio' },
  orders: { view: Orders, title: () => 'Orders' },
  equity: { view: Equity, title: () => 'Total value', flush: true },
  strategy: { view: Strategy, title: () => 'Strategy' },
  metric: { view: Metric, title: () => 'Live metrics', flush: true },
  news: { view: NewsList, title: () => 'News' },
  feed: { view: Feed, title: (p) => String(p.server) },
  ticket: { view: Ticket, title: (p) => `Trade ${p.symbol}` },
  prediction: { view: Prediction, title: (p) => `Prediction market, ${venue(p.exchange)}` },
  watches: { view: Watches, title: () => 'Watching for' },
  compare: { view: Compare, title: (p) => (p.markets ?? []).map((m: any) => m.label ?? m.symbol.split('/')[0]).join(' and '), flush: true },
  recordings: { view: () => <Recordings />, title: () => 'Recordings' },
  journal: { view: ({ props }) => <Journal props={props} />, title: () => 'Journal' },
  note: { view: Note, title: () => 'Note' },
  panel: { view: Panel, title: () => 'Panel', flush: true },
};

/** A file can hold settings that a window cannot work with. It must not take the rest of the app down. */
class Safe extends Component<{ on: string; children: ReactNode }, { error?: string }> {
  state: { error?: string } = {};
  static getDerivedStateFromError = (e: any) => ({ error: String(e?.message ?? e) });
  componentDidUpdate(old: { on: string }) {
    if (this.state.error && old.on !== this.props.on) this.setState({ error: undefined });
  }
  render() {
    return this.state.error ? <p className="empty">This window cannot show what it was asked to. {this.state.error}</p> : this.props.children;
  }
}

/** A window in the sidebar: always there, whichever workspace is open. */
const FIXED = new Set(['book', 'equity', 'metric', 'panel']);
export function SideWidget({ item: { widget, title, props = {}, height }, deskId }: { item: SideSpec; deskId: string }) {
  const { panels } = useApp();
  const { view: View, title: name, flush } = KINDS[widget];
  return (
    <section className={`side-widget of-${widget}`} style={FIXED.has(widget) ? { height: height ?? 220 } : { maxHeight: height }}>
      <h3>{title || (widget === 'panel' && panels.find((p) => p.id === props.id)?.title) || name(props)}</h3>
      <div className={flush ? 'body flush' : 'body'}><Safe on={JSON.stringify(props)}><View props={props} deskId={deskId} /></Safe></div>
    </section>
  );
}

export function Widget({ widget, deskId, expanded, onExpand }: { widget: WidgetSpec; deskId: string; expanded?: boolean; onExpand: () => void }) {
  const { strategies, panels } = useApp();
  const kind = KINDS[widget.kind];
  if (!kind) return null;
  const View = kind.view;
  const named = strategies.find((s) => s.id === (widget.props.id ?? widget.props.strategy))?.name ?? panels.find((p) => p.id === widget.props.id)?.title;
  return (
    <>
      <header className="grip">
        <h3>{widget.title || named || kind.title(widget.props)}</h3>
        <button className="icon" aria-label={expanded ? 'Back to all widgets' : 'Fill the workspace'} title={expanded ? 'Back to all widgets' : 'Fill the workspace'} onMouseDown={(e) => e.stopPropagation()} onClick={onExpand}>{expanded ? '⤡' : '⤢'}</button>
        <button className="icon" aria-label="Remove widget" onMouseDown={(e) => e.stopPropagation()} onClick={() => void call('removeWidget', { deskId, id: widget.id })}>×</button>
      </header>
      <div className={kind.flush ? 'body flush' : 'body'}><Safe on={JSON.stringify(widget.props)}><View props={widget.props} deskId={deskId} id={widget.id} /></Safe></div>
    </>
  );
}
