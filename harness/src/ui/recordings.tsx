import { useState } from 'react';
import type { ReplayResult } from '../shared/types';
import { ago, signed, tone, usd, venue } from './format';
import { call, useAction, useApp } from './store';

const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${(bytes / 1e6).toFixed(1)} MB`);
const gain = (v: number) => (v > 0 ? `+${usd(v)}` : usd(v));
const span = (ms: number) => (ms < 3_600_000 ? `${Math.round(ms / 60_000)} min` : ms < 172_800_000 ? `${(ms / 3_600_000).toFixed(1)} h` : `${(ms / 86_400_000).toFixed(1)} days`);

export function Recordings({ manage }: { manage?: boolean }) {
  const { recordings, settings } = useApp();
  const [exchange, setExchange] = useState('okx');
  const [symbol, setSymbol] = useState('BTC/USDT');
  const [limit, setLimit] = useState(String(settings.recordingLimitGb ?? 5));
  const [deleting, setDeleting] = useState<string>();
  const { run, error, busy } = useAction();
  return (
    <>
      {manage && <p className="muted">Live order books and trades, saved on this computer so strategies can be tested against what was really in the market. Recording runs while the app is open and this computer is awake.</p>}
      {recordings.markets.length > 0 && (
        <table>
          <thead><tr><th>Market</th><th className="num">Recorded</th><th className="num">Size</th><th /></tr></thead>
          <tbody>{recordings.markets.map((r) => {
            const key = `${r.exchange}|${r.symbol}`;
            return (
              <tr key={key}>
                <td>{r.symbol}<small>{venue(r.exchange)}, {r.status === 'recording' ? <span className="up">recording</span> : r.status === 'waiting' ? 'waiting for data' : 'stopped'}</small>{r.problem && r.on && <small className="down">{r.problem}</small>}</td>
                <td className="num">{r.from && r.to ? span(r.to - r.from) : '–'}{r.from && <small>since {ago(r.from) === 'now' ? 'just now' : `${ago(r.from)} ago`}</small>}</td>
                <td className="num">{size(r.bytes)}</td>
                <td className="num">
                  {deleting === key ? <><button className="danger" disabled={busy} onClick={() => run(async () => { await call('recordingDelete', r); setDeleting(undefined); })}>Delete for good</button> <button onClick={() => setDeleting(undefined)}>Keep</button></> : (
                    <><button className="link" disabled={busy} onClick={() => run(() => call(r.on ? 'recordingStop' : 'recordingStart', { exchange: r.exchange, symbol: r.symbol }))}>{r.on ? 'Stop' : 'Record'}</button>{manage && <> <button className="link" onClick={() => setDeleting(key)}>Delete</button></>}</>
                  )}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      {!recordings.markets.length && !manage && <p className="empty">Nothing is recorded yet. Ask for a strategy that depends on order books, or add a market in Settings.</p>}
      {recordings.markets.length > 0 && <p className="foot">{size(recordings.usedBytes)} of {settings.recordingLimitGb ?? 5} GB used</p>}
      {manage && (
        <>
          <form className="bar" onSubmit={(e) => { e.preventDefault(); void run(() => call('recordingStart', { exchange: exchange.trim().toLowerCase(), symbol: symbol.trim() })); }}>
            <input aria-label="Exchange" required value={exchange} onChange={(e) => setExchange(e.target.value)} />
            <input aria-label="Market" required value={symbol} onChange={(e) => setSymbol(e.target.value)} />
            <button className="primary" disabled={busy}>{busy ? 'Working' : 'Record'}</button>
          </form>
          <label className="field"><span>Disk space for recordings, GB</span><input className="num" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} onBlur={() => run(() => call('saveRecordingLimit', { gb: limit }))} /><small>When it is full, recording stops and you are told. Nothing is deleted by itself.</small></label>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </>
  );
}

export function Replay({ r, version }: { r: ReplayResult; version: number }) {
  const { orders: o } = r;
  return (
    <section className="backtest">
      <h4>{r.final ? 'Final test' : 'Backtest'} on {span(r.to - r.from)} of recorded order books{r.version !== version && ' (an older version of the code)'}</h4>
      <p className="muted">{r.final ? `On data no earlier backtest had seen, after ${r.tries} ${r.tries === 1 ? 'try' : 'tries'}.` : `Try ${r.tries} on development data. The newest part is held back for a final test.`}</p>
      {r.startUsd > 0 && (
        <table><tbody>
          <tr><td>Result</td><td className={`num ${tone(r.profitUsd)}`}>{gain(r.profitUsd)} ({signed(r.returnPct, 2, '%')})</td></tr>
          <tr><td>Same balances left alone</td><td className="num">{gain(r.holdUsd)}</td></tr>
          <tr><td>Fees paid</td><td className="num">{usd(r.feesUsd)}</td></tr>
          <tr><td>Worst drop</td><td className="num">{r.maxDrawdownPct.toFixed(2)}%</td></tr>
          <tr><td>Orders</td><td className="num">{o.sent} sent, {o.filled} filled{o.partlyFilled > 0 && `, ${o.partlyFilled} in part`}{o.rejected > 0 && `, ${o.rejected} refused`}</td></tr>
        </tbody></table>
      )}
      {r.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
    </section>
  );
}
