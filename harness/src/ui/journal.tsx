import { useMemo, useState } from 'react';
import type { JournalSplit, JournalView } from '../shared/journal';
import { LineChart, type Line } from './charts';
import { price, tone, usd } from './format';
import { call, useAction, useApp, usePoll } from './store';

const PERIODS: [number, string][] = [[1, '24 h'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']];
const SPLITS: [JournalSplit, string][] = [['market', 'Market'], ['source', 'Traded by'], ['account', 'Account'], ['weekday', 'Weekday'], ['hour', 'Hour']];
const gain = (v: number) => (Math.abs(v) < 0.005 ? '$0.00' : `${v > 0 ? '+' : ''}${usd(v)}`);
const feel = (v: number) => tone(Math.round(v * 100));
const when = (t: number) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const lasted = (ms: number) => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : ms < 172_800_000 ? `${Math.round(ms / 3_600_000)} h` : `${Math.round(ms / 86_400_000)} days`);

/** What was really made, after fees and funding. */
export function Journal({ props = {} }: { props?: Record<string, any> }) {
  const { accounts } = useApp();
  const [days, setDays] = useState<number>(Number(props.days) || 30);
  const [scope, setScope] = useState<string | undefined>(props.scope ?? props.account);
  const [split, setSplit] = useState<JournalSplit>('market');
  const [round, setRound] = useState(0);
  const { run, error: failed, busy } = useAction();
  const { value: v, error } = usePoll<JournalView>('journal', { days, scope, round }, 10_000);
  const lines = useMemo<Line[]>(() => [{ label: 'Result', color: '--accent', points: v?.curve ?? [] }], [v?.curve.length, v?.netUsd]);
  if (!v) return <p className="empty">{error ?? 'Adding up your trades…'}</p>;
  const older = v.accounts.filter((a) => a.env !== 'paper' && a.since && Date.now() - days * 86_400_000 < a.since - 86_400_000);
  const reading = busy || v.accounts.some((a) => a.busy);
  const both = accounts.some((a) => a.env === 'live') && accounts.some((a) => a.env !== 'live');
  const empty = !v.trips.length && !v.feesUsd && !v.fundingUsd;
  return (
    <div className="journal">
      <div className="bar">
        <div className="segments" role="group" aria-label="Period">{PERIODS.map(([d, label]) => <button key={d} aria-pressed={d === days} onClick={() => setDays(d)}>{label}</button>)}</div>
        <select aria-label="Accounts" value={scope ?? v.scope} onChange={(e) => setScope(e.target.value)}>
          {(both || !accounts.some((a) => a.env !== 'live')) && <option value="real">All real money</option>}
          {accounts.some((a) => a.env !== 'live') && <option value="practice">All paper and test</option>}
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        {reading && <span className="muted">Reading trades from the exchange…</span>}
      </div>
      <div className="result"><b className={`num ${feel(v.netUsd)}`}>{gain(v.netUsd)}</b><span className="muted">locked in, after fees and funding</span></div>
      <dl className="metrics">
        <div><dt>Before costs</dt><dd className="num">{gain(v.grossUsd)}</dd></div>
        <div><dt>Fees</dt><dd className="num">{gain(-v.feesUsd)}</dd></div>
        <div><dt>Funding</dt><dd className="num">{gain(v.fundingUsd)}</dd></div>
        <div><dt>Closed trades</dt><dd className="num">{v.trades}</dd></div>
        <div><dt>Won</dt><dd className="num">{v.trades ? `${Math.round((v.wins / v.trades) * 100)}%` : '–'}</dd></div>
        <div><dt>Average win</dt><dd className="num">{v.wins ? gain(v.avgWinUsd) : '–'}</dd></div>
        <div><dt>Average loss</dt><dd className="num">{v.trades > v.wins ? gain(v.avgLossUsd) : '–'}</dd></div>
        <div><dt>Still open</dt><dd className={`num ${feel(v.openUsd)}`}>{gain(v.openUsd)}</dd></div>
      </dl>
      {(v.missing.length > 0 || failed) && (
        <details className="missing" open={v.missing.length < 3}>
          <summary>What is not included</summary>
          <ul>{v.missing.map((m) => <li key={m}>{m}</li>)}</ul>
          {older.length > 0 && <button disabled={reading} onClick={() => run(async () => { await Promise.all(older.map((a) => call('journalRead', { id: a.id, days }))); setRound((n) => n + 1); })}>Read older trades</button>}
          {failed && <p className="error">{failed}</p>}
        </details>
      )}
      {empty ? <p className="empty">No trades in this period. Every fill shows up here by itself, whoever placed the order.</p> : (
        <>
          {v.curve.length > 1 && <div className="curve"><LineChart area lines={lines} format={(x) => usd(x)} /></div>}
          <div className="bar"><h4 className="grow">Where it was made and lost</h4><div className="segments" role="group" aria-label="Split by">{SPLITS.map(([k, label]) => <button key={k} aria-pressed={k === split} onClick={() => setSplit(k)}>{label}</button>)}</div></div>
          <table><thead><tr><th>{SPLITS.find(([k]) => k === split)![1]}</th><th className="num">Trades</th><th className="num">Won</th><th className="num">Fees</th><th className="num">Funding</th><th className="num">Result</th></tr></thead>
            <tbody>{v.by[split].map((r) => <tr key={r.key}><td>{r.key}</td><td className="num">{r.trades}</td><td className="num">{r.trades ? `${Math.round((r.wins / r.trades) * 100)}%` : '–'}</td><td className="num muted">{gain(-r.fees)}</td><td className="num muted">{gain(r.funding)}</td><td className={`num ${feel(r.net)}`}>{gain(r.net)}</td></tr>)}</tbody></table>
          <h4>Trades</h4>
          <table><thead><tr><th>Trade</th><th>Opened</th><th className="num">Size</th><th className="num">In</th><th className="num">Out</th><th className="num">Costs</th><th className="num">Result</th></tr></thead>
            <tbody>{v.trips.slice(0, 100).map((t, i) => (
              <tr key={i} title={t.reason}>
                <td><b>{t.symbol}</b> {t.side === 'short' && 'short'}<small>{t.source}{v.accounts.length > 1 && `, ${v.accounts.find((a) => a.id === t.account)?.name}`}</small></td>
                <td>{when(t.opened)}<small>{t.closed ? `for ${lasted(t.closed - t.opened)}` : 'still open'}</small></td>
                <td className="num">{usd(t.sizeUsd, 0)}</td><td className="num">{price(t.entry)}</td><td className="num">{t.exit === undefined ? '–' : price(t.exit)}</td>
                <td className="num muted">{gain(t.fundingUsd - t.feesUsd)}</td><td className={`num ${feel(t.netUsd)}`}>{gain(t.netUsd)}</td>
              </tr>
            ))}</tbody></table>
          {v.trips.length > 100 && <p className="foot">The newest 100 of {v.trips.length} trades. Ask the AI about older ones.</p>}
        </>
      )}
    </div>
  );
}
