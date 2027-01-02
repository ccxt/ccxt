import { useEffect, useRef, useState } from 'react';
import { ACTIONS, LIMIT_NAMES, PLAIN, pressed, sayKey, type Action, type Layout, type LimitsAsk } from '../shared/custom';
import type { Look } from '../shared/look';
import type { Limits } from '../shared/types';
import { SETTLE_MS } from './chat';
import { Field, LimitFields, Modal } from './settings';
import { call, isMac, useAction, useApp } from './store';

const LIGHT = { back: '#e9edf0', bg: '#ffffff', line: '#d5dce2', accent: '#96610a', up: '#0d7f69', down: '#bd4527' };
const DARK = { back: '#0f1419', bg: '#151b22', line: '#2a343f', accent: '#e8b04b', up: '#45b8a0', down: '#e9795d' };
const NAMES = { dark: 'Dark', light: 'Light', system: 'Follow system' };

const MiniTheme = ({ c }: { c: typeof DARK | Look['colors'] }) => (
  <span className="mini theme" style={{ background: c.line, borderColor: c.line }}>
    <i style={{ background: c.back, gridRow: '1 / 3' }} /><i style={{ background: c.back }} />
    <span className="bars" style={{ background: c.bg }}>{[14, 22, 17, 28, 20].map((h, i) => <i key={i} style={{ height: h, background: i === 4 ? c.accent : i % 2 ? c.up : c.down }} />)}</span>
  </span>
);

function MiniLayout({ l }: { l: Layout }) {
  const { side, show, width } = l.sidebar;
  const cols = [show && side === 'left' && 's', l.chat.side === 'left' && 'c', 'w', l.chat.side === 'right' && 'c', show && side === 'right' && 's'].filter(Boolean) as string[];
  const size = { s: `${width / 14}px`, c: `${l.chat.size / 14}px`, w: '1fr' } as Record<string, string>;
  const rows = [cols.map((c) => (c === 's' ? 's' : 't')), cols, ...(l.chat.side === 'bottom' ? [cols.map((c) => (c === 's' ? 's' : 'c'))] : [])];
  return (
    <span className="mini layout" style={{ gridTemplateColumns: cols.map((c) => size[c]).join(' '), gridTemplateRows: l.chat.side === 'bottom' ? '7px 1fr 17px' : '7px 1fr', gridTemplateAreas: rows.map((r) => `"${r.join(' ')}"`).join(' ') }}>
      {[...new Set(rows.flat())].map((a) => <i key={a} className={a} style={{ gridArea: a }} />)}
    </span>
  );
}

/** Press the new keys right on the button. Delete switches the shortcut off. */
function KeyButton({ action, value, onChange }: { action: Action; value: string; onChange: (key: string) => void }) {
  const [listening, setListening] = useState(false);
  return (
    <button aria-label={`Shortcut for ${ACTIONS[action][0]}`} className={value ? undefined : 'empty'} onClick={() => setListening(true)} onBlur={() => setListening(false)} onKeyDown={(e) => {
      if (!listening || ['Meta', 'Control', 'Alt', 'Shift', 'Tab'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      setListening(false);
      if (e.key === 'Escape') return;
      onChange(e.key === 'Backspace' || e.key === 'Delete' ? '' : pressed(e.nativeEvent, isMac));
    }}>{listening ? 'Press keys' : value ? sayKey(value, isMac) : 'Off'}</button>
  );
}

function Share() {
  const { desks, custom } = useApp();
  const own = !(PLAIN as readonly string[]).includes(custom!.theme);
  const [desk, setDesk] = useState(desks.find((d) => d.widgets.length)?.id ?? '');
  const [parts, setParts] = useState({ theme: own, layout: true, keys: false, workspace: Boolean(desk) });
  const [name, setName] = useState('');
  const [made, setMade] = useState<{ file: string; left: string[] }>();
  const { run, error, busy } = useAction();
  const box = (key: keyof typeof parts, label: string, off = false) => <label className="check"><input type="checkbox" disabled={off} checked={parts[key] && !off} onChange={(e) => setParts({ ...parts, [key]: e.target.checked })} /><span>{label}</span></label>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run(async () => setMade(await call('share', { name: name || desks.find((d) => d.id === desk)?.name, parts: { ...parts, theme: parts.theme && own, workspace: parts.workspace && Boolean(desk) }, deskId: desk || undefined }))); }}>
      <p>Puts what you choose into one file that you can send to someone. Your accounts, balances, strategies, notes and connectors stay out.</p>
      <div>
        {box('theme', own ? 'The theme' : 'The theme (choose one other than dark or light first)', !own)}{box('layout', 'The layout')}{box('keys', 'The shortcuts')}{box('workspace', 'The windows of a workspace', !desk)}
      </div>
      {parts.workspace && desk && <Field label="Workspace"><select value={desk} onChange={(e) => setDesk(e.target.value)}>{desks.filter((d) => d.widgets.length).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>}
      <Field label="Name"><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={desks.find((d) => d.id === desk)?.name ?? 'My workspace'} /></Field>
      {error && <p className="error">{error}</p>}
      <div className="bar"><button className="primary" disabled={busy}>Make the file</button>{made && <button type="button" onClick={() => void window.harness.openData(made.file)}>Show the file</button>}</div>
      {made && <p role="status">Saved as {made.file.replace('shared/', '')}.{made.left.length > 0 && ` Left out, because they need your strategies, notes or connectors: ${made.left.join(', ')}.`} Titles you wrote yourself are in it, so look at those before you send it.</p>}
    </form>
  );
}

interface Preview { name: string; theme?: Look; layout?: string; keys?: number; workspace?: { name: string; windows: number }; panels: { title: string; html: string; sites: string[] }[]; newSites: string[]; sites: string[]; access: string }

function TakeOver() {
  const [text, setText] = useState('');
  const [inside, setInside] = useState<Preview>();
  const [parts, setParts] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const { run, error, busy } = useAction();
  const read = (file?: File) => file && void run(async () => {
    setInside(undefined);
    setDone('');
    if (file.size > 3_000_000) throw new Error('This file is too large');
    const text = await file.text();
    const p: Preview = await call('readShared', { text });
    setText(text);
    setParts({ theme: Boolean(p.theme), layout: Boolean(p.layout), workspace: Boolean(p.workspace) });
    setInside(p);
  });
  const box = (key: string, label: string, hint?: string) => <label className="check"><input type="checkbox" checked={parts[key] ?? false} onChange={(e) => setParts({ ...parts, [key]: e.target.checked })} /><span>{label}{hint && <small>{hint}</small>}</span></label>;
  return (
    <>
      <p>Use a file that someone shared with you. It is added next to what you have, and replaces nothing except shortcuts, if you choose those.</p>
      <input ref={input} type="file" accept=".json" aria-label="Shared file" hidden onChange={(e) => { read(e.target.files?.[0]); e.target.value = ''; }} />
      <button disabled={busy} onClick={() => input.current?.click()}>Choose a file</button>
      {inside && (
        <div className="shared">
          <h4>{inside.name}</h4>
          {inside.theme && <div style={{ width: 118 }}><MiniTheme c={inside.theme.colors} /></div>}
          {inside.theme && box('theme', `Theme “${inside.theme.name}”`)}
          {inside.layout && box('layout', `Layout “${inside.layout}”`)}
          {inside.workspace && box('workspace', `Workspace “${inside.workspace.name}”`, `${inside.workspace.windows} windows, as a new workspace`)}
          {inside.keys !== undefined && box('keys', 'Shortcuts', 'Replaces yours')}
          {inside.panels.length > 0 && <>
            <p className="warn">{inside.panels.length === 1 ? 'One window is a panel' : `${inside.panels.length} windows are panels`} with code that someone else wrote. A panel can see your balances and open orders. It cannot trade without asking you, and it stays offline unless you allow its websites.</p>
            {inside.panels.map((p, i) => <details key={i}><summary>Code of “{p.title}”{p.sites.length > 0 && `, wants ${p.sites.join(', ')}`}</summary><pre>{p.html}</pre></details>)}
            {inside.sites.length > 0 && inside.access !== 'off' && box('sites', `Let these panels reach ${inside.sites.join(', ')}`, 'They could send what they see there. Only allow this if you trust who made the file and know these sites.')}
          </>}
          <div className="bar"><button className="primary" disabled={busy || !Object.values(parts).some(Boolean)} onClick={() => void run(async () => {
            const { deskId } = await call('takeShared', { text, parts });
            setInside(undefined);
            setDone(deskId ? 'Added. The new workspace is in your list.' : 'Added, and in use now.');
          })}>Add what is ticked</button><button onClick={() => setInside(undefined)}>Cancel</button></div>
        </div>
      )}
      {done && <p role="status">{done}</p>}
      {error && <p className="error">{error}</p>}
    </>
  );
}

export function LookPage() {
  const { custom } = useApp();
  const { run, error } = useAction();
  if (!custom) return <p>Themes, layouts and shortcuts are changed on the computer.</p>;
  const choose = (change: object) => void run(() => call('chooseCustom', change));
  return (
    <>
      <p>Ask the AI in the chat, such as “make it look like an old terminal” or “put my watchlist in a sidebar on the right”. Everything here is also a plain file, with a guide in it for Claude Code, Codex or any other agent on your computer.</p>
      <button onClick={() => void window.harness.openData('custom')}>Open the folder</button>
      {custom.problems.length > 0 && <div className="missing"><b>These files were not used</b><ul>{custom.problems.map((p) => <li key={p.file}>{p.file}: {p.text}</li>)}</ul></div>}
      {error && <p className="error">{error}</p>}
      <h4>Theme</h4>
      <div className="swatches">
        {PLAIN.map((id) => <button key={id} aria-pressed={custom.theme === id} onClick={() => choose({ theme: id })}><MiniTheme c={id === 'light' ? LIGHT : DARK} />{NAMES[id]}</button>)}
        {custom.themes.map(({ id, look }) => <button key={id} aria-pressed={custom.theme === id} onClick={() => choose({ theme: id })}><MiniTheme c={look.colors} />{look.name}</button>)}
      </div>
      <h4>Layout</h4>
      <div className="swatches">{custom.layouts.map(({ id, layout }) => <button key={id} aria-pressed={custom.layout === id} onClick={() => choose({ layout: id })}><MiniLayout l={layout} />{layout.name}</button>)}</div>
      <h4>Shortcuts</h4>
      <p className="muted">Click one and press the keys you want. Delete switches it off. No shortcut approves an order.</p>
      <div className="keys">{(Object.keys(ACTIONS) as Action[]).map((a) => [<span key={a}>{ACTIONS[a][0]}</span>, <KeyButton key={`${a} key`} action={a} value={custom.keys[a]} onChange={(key) => void run(() => call('saveKeys', { keys: { [a]: key } }))} />])}</div>
      <h4>Share</h4>
      <Share />
      <h4>Use a shared file</h4>
      <TakeOver />
    </>
  );
}

/** Opened by the AI after a limit refused something. It shows the limits as they are: only the user types in here. */
export function LimitsDialog({ ask }: { ask: LimitsAsk }) {
  const { settings } = useApp();
  const account = settings.accounts.find((a) => a.id === ask.account);
  const [limits, setLimits] = useState<Limits | undefined>(account?.limits);
  const [ready, setReady] = useState(false);
  const { run, error, busy } = useAction();
  // It can appear under a click that was meant for something else.
  useEffect(() => { const t = setTimeout(() => setReady(true), SETTLE_MS); return () => clearTimeout(t); }, []);
  const [closed, setClosed] = useState(false);
  // Gone at once: the AI goes on right away, and the chat has to be free for the user.
  const done = () => { setClosed(true); void call('limitsDone', { id: ask.id }); };
  useEffect(() => { if (!account) done(); }, [account]);
  if (!account || !limits || closed) return null;
  return (
    <Modal label={`Limits of ${account.name}`} onClose={done}>
      <form className="confirm wide limits-ask" onSubmit={(e) => { e.preventDefault(); if (ready) void run(async () => { await call('saveAccount', { account: { ...account, limits } }); done(); }); }}>
        <h2>Limits of {account.name}{account.env === 'live' && <> <span className="tag live">Real money</span></>}</h2>
        <div className="why"><p>{ask.reason}</p>{ask.limit && <small>Stopped by: {LIMIT_NAMES[ask.limit]}{ask.needed && `. Needed: ${ask.needed}`}</small>}</div>
        {ask.outside && <p className="warn">The AI has read text from outside in this chat, such as news or a file. Make sure this is something you asked for.</p>}
        <LimitFields limits={limits} onChange={setLimits} needs={ask.limit} account={ask.account} />
        <p className="muted">Nothing is filled in for you, and the AI cannot change these. A new limit stays until you change it again.</p>
        {error && <p className="error">{error}</p>}
        <div className="bar"><button className="primary" disabled={busy || !ready}>Save limits</button><button type="button" onClick={done}>Leave them as they are</button></div>
      </form>
    </Modal>
  );
}
