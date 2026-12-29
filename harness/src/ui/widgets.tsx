import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AccountView, StrategyView, WidgetSpec } from '../shared/types';
import { CandleChart, LineChart, type Line } from './charts';
import { ago, amount, clock, decimals, Markdown, price, signed, tone, usd, venue, words } from './format';
import { Recordings, Replay } from './recordings';
import { call, listen, onMetric, useAction, useApp, useFeed, usePoll } from './store';
import { lookVars, useTheme } from './theme';

type Props = { props: Record<string, any>; deskId: string };

const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
const Waiting = ({ error }: { error?: string }) => <Empty>{error ?? 'Waiting for the first update…'}</Empty>;
const Tag = ({ env }: { env: string }) => <span className={`tag ${env === 'live' ? 'live' : ''}`}>{env === 'live' ? 'Real money' : env === 'paper' ? 'Paper' : env === 'demo' ? 'Demo' : 'Testnet'}</span>;

function Chart({ props, deskId }: Props) {
  const [timeframe, setTimeframe] = useState(props.timeframe ?? '15m');
  useEffect(() => setTimeframe(props.timeframe ?? '15m'), [props.timeframe]);
  const rows = useFeed<number[][]>(`candles|${props.exchange}|${props.symbol}|${timeframe}`);
  const ticker = useFeed<any>(`ticker|${props.exchange}|${props.symbol}`);
  const { orders, accounts, desks } = useApp();
  const drawings = desks.find((d) => d.id === deskId)?.drawings?.[`${props.exchange}|${props.symbol}`];
  const here = accounts.filter((a) => a.exchange === props.exchange).map((a) => a.id).join();
  const fills = useMemo(() => orders.filter((o) => o.symbol === props.symbol && o.filled > 0 && here.split(',').includes(o.account)), [orders, props.symbol, here]);
  const resting = useMemo(() => {
    const mine = accounts.filter((a) => a.exchange === props.exchange);
    const all = [...mine.flatMap((a) => a.openOrders), ...orders.filter((o) => mine.some((a) => a.id === o.account))];
    return [...new Map(all.map((o) => [o.exchangeId ?? o.id, o])).values()].filter((o) => o.symbol === props.symbol && o.status === 'open' && o.price);
  }, [orders, accounts, props.symbol, props.exchange]);
  return (
    <div className="column fill">
      <div className="bar">
        <b className="num big">{price(ticker?.last)}</b>
        <span className={`num ${tone(ticker?.changePct)}`}>{ticker?.changePct !== undefined && signed(ticker.changePct, 2, '%')}</span>
        {resting.length > 0 && <span className="muted">{resting.length} open {resting.length === 1 ? 'order' : 'orders'}</span>}
        <span className="grow" />
        {drawings && <button className="link" onClick={() => void call('clearDrawings', { deskId, exchange: props.exchange, symbol: props.symbol })}>Clear drawings</button>}
        <div className="segments" role="group" aria-label="Candle size">
          {['1m', '5m', '15m', '1h', '4h', '1d'].map((t) => <button key={t} aria-pressed={t === timeframe} onClick={() => setTimeframe(t)}>{t}</button>)}
        </div>
      </div>
      <div className="grow relative">{rows ? <CandleChart key={`${props.exchange}${props.symbol}${timeframe}`} rows={rows} fills={fills} resting={resting} drawings={drawings} /> : <Waiting />}</div>
    </div>
  );
}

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
          <tr key={o.id} title={o.reason}>
            <td className="num muted">{clock(o.time)}</td>
            <td><span className={o.side === 'buy' ? 'up' : 'down'}>{o.side === 'buy' ? 'Buy' : 'Sell'}</span> <span className="num">{amount(o.amount)}</span> {o.symbol.split(':')[0]}<small>{accounts.find((a) => a.id === o.account)?.name ?? o.account}</small></td>
            <td className="num">{price(o.average ?? o.price)}</td>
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

function Ticket({ props }: Props) {
  const { accounts } = useApp();
  const fits = accounts.filter((a) => a.exchange === props.exchange);
  const [account, setAccount] = useState(props.account ?? '');
  const chosen = fits.find((a) => a.id === account || a.name === account) ?? fits[0];
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [type, setType] = useState<'market' | 'limit'>('market');
  const [size, setSize] = useState('');
  const [limit, setLimit] = useState('');
  const [done, setDone] = useState<string>();
  const { run, error, busy } = useAction();
  const t = useFeed<any>(`ticker|${props.exchange}|${props.symbol}`);
  const base = String(props.symbol).split('/')[0];
  if (!chosen) return <Empty>No account trades on {venue(props.exchange)}. Add one in Settings.</Empty>;
  const cost = Number(size) * (type === 'limit' ? Number(limit) : t?.last ?? 0);
  return (
    <form className="ticket" onSubmit={(e) => {
      e.preventDefault();
      setDone(undefined);
      void run(async () => {
        const [r] = await call('order', { intent: { account: chosen.id, symbol: props.symbol, side, type, amount: Number(size), ...(type === 'limit' && { price: Number(limit) }) } });
        if (r.status === 'rejected') throw new Error(r.error ?? 'Rejected');
        setDone(r.status === 'filled' ? `Filled at ${price(r.average)}` : 'Resting in the book');
      });
    }}>
      <div className="segments wide" role="group" aria-label="Side"><button type="button" aria-pressed={side === 'buy'} className="up" onClick={() => setSide('buy')}>Buy</button><button type="button" aria-pressed={side === 'sell'} className="down" onClick={() => setSide('sell')}>Sell</button></div>
      <div className="segments wide" role="group" aria-label="Order type"><button type="button" aria-pressed={type === 'market'} onClick={() => setType('market')}>Market</button><button type="button" aria-pressed={type === 'limit'} onClick={() => setType('limit')}>Limit</button></div>
      {fits.length > 1 && <label>Account<select value={chosen.id} onChange={(e) => setAccount(e.target.value)}>{fits.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
      <label>Amount, {base}<input className="num" inputMode="decimal" required value={size} onChange={(e) => setSize(e.target.value)} /></label>
      {type === 'limit' && <label>Price<input className="num" inputMode="decimal" required value={limit} placeholder={price(t?.last)} onChange={(e) => setLimit(e.target.value)} /></label>}
      <button className="primary" disabled={busy || !(Number(size) > 0)}>{side === 'buy' ? 'Buy' : 'Sell'} {base}{cost > 0 && ` for about ${usd(cost)}`}</button>
      <p className="foot"><Tag env={chosen.env} /> {chosen.name}</p>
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
  const say = (c: any) => ({ price: `${c.symbol} ${c.op} ${c.value}`, move: `${c.symbol} moves ${c.pct}% in ${c.minutes} min`, every: `every ${c.minutes} min`, daily: `daily at ${c.time}`, news: `news: ${c.keywords?.join(', ')}`, mcp: `${c.server}: ${c.event}` })[c.kind as string];
  return <table><tbody>{list.map((w) => <tr key={w.id}><td>{w.name}<small>{say(w.condition)}</small>{w.error && <small className="down">{w.error}</small>}</td><td className="muted">{w.action === 'wake' ? 'wakes the AI' : 'tells you'}{w.lastFired && <small>last {ago(w.lastFired)}</small>}</td><td className="num"><button className="link" onClick={() => void call('removeWatch', { id: w.id })}>Remove</button></td></tr>)}</tbody></table>;
}

/** Hosts AI-written HTML. The frame has no origin, no network and no Node; this is its only way out. */
function Panel({ props, deskId }: Props) {
  const panel = useApp().panels.find((p) => p.id === props.id);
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
  }, [props.id, version, deskId]);
  useEffect(() => frame.current?.contentWindow?.postMessage({ type: 'theme', theme: document.documentElement.dataset.theme, vars: lookVars() }, '*'), [theme]);
  if (!panel) return <Empty>This panel was removed.</Empty>;
  return (
    <div className="column fill">
      <iframe ref={frame} key={version} className="grow" title={panel.title} sandbox="allow-scripts" src={`panel://${panel.id}/?v=${version}`} />
      {problem && <p className="error">{problem} <button className="link" onClick={() => void call('chat', { deskId, text: `The panel "${panel.title}" (${panel.id}) shows this error: ${problem}. Please fix it.` })}>Ask the AI to fix it</button></p>}
    </div>
  );
}

const Note = ({ props }: Props) => <Markdown text={String(props.markdown ?? '')} />;

const KINDS: Record<string, { view: (p: Props) => ReactNode; title: (p: any) => string; flush?: boolean }> = {
  chart: { view: Chart, title: (p) => `${p.symbol}, ${venue(p.exchange)}`, flush: true },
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
  ticket: { view: Ticket, title: (p) => `Trade ${p.symbol}` },
  prediction: { view: Prediction, title: (p) => `Prediction market, ${venue(p.exchange)}` },
  watches: { view: Watches, title: () => 'Watching for' },
  compare: { view: Compare, title: (p) => (p.markets ?? []).map((m: any) => m.label ?? m.symbol.split('/')[0]).join(' and '), flush: true },
  recordings: { view: () => <Recordings />, title: () => 'Recordings' },
  note: { view: Note, title: () => 'Note' },
  panel: { view: Panel, title: () => 'Panel', flush: true },
};

export function Widget({ widget, deskId }: { widget: WidgetSpec; deskId: string }) {
  const { strategies, panels } = useApp();
  const kind = KINDS[widget.kind];
  if (!kind) return null;
  const View = kind.view;
  const named = strategies.find((s) => s.id === (widget.props.id ?? widget.props.strategy))?.name ?? panels.find((p) => p.id === widget.props.id)?.title;
  return (
    <>
      <header className="grip">
        <h3>{widget.title || named || kind.title(widget.props)}</h3>
        <button className="icon" aria-label="Remove widget" onMouseDown={(e) => e.stopPropagation()} onClick={() => void call('removeWidget', { deskId, id: widget.id })}>×</button>
      </header>
      <div className={kind.flush ? 'body flush' : 'body'}><View props={widget.props} deskId={deskId} /></div>
    </>
  );
}
