import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { MAX_FILES, type Attachment } from '../shared/files';
import type { Approval, ChatItem, Desk } from '../shared/types';
import { Markdown } from './format';
import { readFile } from './files';
import { call, openSettings, useAction, useApp } from './store';

/** A card that appears or moves under the cursor must not take a click meant for the one before it. */
export const SETTLE_MS = 700;

export function ApprovalCard({ a, place }: { a: Approval; place: number }) {
  const { run, busy } = useAction();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, []);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    const t = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, [place]);
  const decide = (ok: boolean) => run(() => call('decide', { id: a.id, ok }));
  const minutes = Math.max(1, Math.ceil((a.expires - Date.now()) / 60_000));
  return (
    <section className="approval" aria-label="Needs your decision">
      <h4>{a.title}</h4>
      <dl>{a.lines.map((l, i) => <div key={i}><dt>{l.label}</dt><dd className="num">{l.value}</dd></div>)}</dl>
      {a.why && <p>{a.why}</p>}
      {a.code && <details><summary>Read the code</summary><pre>{a.code}</pre></details>}
      <div className="bar">
        <button className="primary" disabled={busy || !settled} onClick={() => decide(true)}>Approve</button>
        <button disabled={busy || !settled} onClick={() => decide(false)}>Decline</button>
        <small className="muted">Declines itself in {minutes} min</small>
      </div>
    </section>
  );
}

function Tools({ items }: { items: ChatItem[] }) {
  const [open, setOpen] = useState(false);
  const last = items[items.length - 1].tool!;
  const running = items.find((i) => i.tool!.status === 'running')?.tool;
  const failed = items.filter((i) => i.tool!.status === 'error').length;
  return (
    <div className="tools">
      <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i className={running ? 'pulse' : ''} />{running?.label ?? last.label}{items.length > 1 && ` and ${items.length - 1} more`}{failed > 0 && <span className="muted">, {failed} retried</span>}
      </button>
      {open && <ol>{items.map((i) => <li key={i.id}><details><summary className={i.tool!.status === 'error' ? 'down' : ''}>{i.tool!.label}</summary><pre>{i.tool!.detail ?? 'Running…'}</pre></details></li>)}</ol>}
    </div>
  );
}

/** What a message can bring along: files, and what the connected servers offer. */
function Plus({ onFiles }: { onFiles: (files: File[]) => void }) {
  const { mcp } = useApp();
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const pick = (work: () => void) => () => { menu.current?.hidePopover(); work(); };
  return (
    <>
      <button type="button" className="plus" aria-label="Attach files or open connectors" popoverTarget={id}>+</button>
      <input ref={input} type="file" multiple hidden onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <div ref={menu} id={id} popover="auto" className="plus-menu">
        <button type="button" onClick={pick(() => input.current?.click())}><b>Attach files</b><small>Pictures, PDFs, CSV and text</small></button>
        <button type="button" onClick={pick(() => openSettings('mcp'))}><b>MCP connectors</b><small>{mcp.length ? 'Add or remove connectors' : 'Connect news, on-chain data or your own tools'}</small></button>
        {mcp.length > 0 && <ul>{mcp.map((m) => <li key={m.id}><span>{m.name}</span><small className={m.error ? 'down' : 'muted'}>{m.status === 'ready' ? `${m.tools} tools` : m.error ? 'Not working' : m.status}</small></li>)}</ul>}
      </div>
    </>
  );
}

export interface Held { text: string; files: Attachment[] }

export function Composer({ desk, big, onNeedProvider }: { desk: Desk; big?: boolean; onNeedProvider: (held: Held) => void }) {
  const { settings } = useApp();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const { run, error } = useAction();
  const add = (picked: File[]) => {
    if (!picked.length) return;
    void run(async () => {
      if (files.length + picked.length > MAX_FILES) throw new Error(`Attach at most ${MAX_FILES} files at a time.`);
      const read = await Promise.all(picked.map(readFile));
      setFiles((all) => [...all, ...read].slice(0, MAX_FILES));
      box.current?.focus();
    });
  };
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), [desk.id]);
  useEffect(() => {
    const start = (e: Event) => { setText((t) => (e as CustomEvent).detail + t); box.current?.focus(); };
    window.addEventListener('compose', start);
    return () => window.removeEventListener('compose', start);
  }, []);
  useLayoutEffect(() => {
    const el = box.current!;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 1, 220)}px`;
    el.style.overflowY = el.scrollHeight > 220 ? 'auto' : 'hidden';
  }, [text]);
  const send = () => {
    const clean = text.trim();
    if (!clean && !files.length) return;
    if (!settings.activeProvider) return onNeedProvider({ text: clean, files });
    void run(() => call('chat', { deskId: desk.id, text: clean, files })).then((ok) => { if (ok) { setText(''); setFiles([]); } });
  };
  const working = desk.state === 'working' || desk.state === 'blocked';
  return (
    <form className={big ? "composer big" : "composer"} onSubmit={(e) => (e.preventDefault(), send())}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]); }}>
      {files.length > 0 && <ul className="files">{files.map((f, i) => <li key={i}>{f.type.startsWith('image/') && <img src={`data:${f.type};base64,${f.data}`} alt="" />}<span>{f.name}</span><button type="button" className="icon" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, n) => n !== i))}>×</button></li>)}</ul>}
      <textarea ref={box} rows={big ? 3 : 1} value={text} aria-label="Message" placeholder={big ? 'Describe a strategy, ask a question, or name something to watch' : working ? 'Add something while it works' : 'Ask, or tell it to change something'}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => { const pasted = [...e.clipboardData.files]; if (pasted.length) { e.preventDefault(); add(pasted); } }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
      <div className="bar">
        <Plus onFiles={add} />
        <ProviderName />
        <span className="grow" />
        {working && !text.trim() && !files.length ? <button type="button" onClick={() => void call('stopAgent', { deskId: desk.id })}>Stop</button> : <button className="primary" disabled={!text.trim() && !files.length}>Send</button>}
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function ProviderName() {
  const { settings } = useApp();
  const p = settings.providers.find((x) => x.id === settings.activeProvider);
  if (!p) return <small className="muted">No AI chosen yet</small>;
  const plan = p.kind === 'chatgpt' && <small className="muted">Using ChatGPT plan. <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Manage usage</a></small>;
  if (settings.providers.length === 1) return <> <button type="button" className="quiet" title="Change the AI model" onClick={() => openSettings('ai')}>{p.model}</button>{plan}</>;
  return <><select className="quiet" aria-label="AI model" value={p.id} onChange={(e) => (e.target.value ? void call('useProvider', { id: e.target.value }) : openSettings('ai'))}>{settings.providers.map((x) => <option key={x.id} value={x.id}>{x.model}</option>)}<option value="">Change models…</option></select>{plan}</>;
}

export function Chat({ desk, onNeedProvider }: { desk: Desk; onNeedProvider: (held: Held) => void }) {
  const { drafts, approvals } = useApp();
  const draft = drafts[desk.id];
  const mine = approvals.filter((a) => !a.deskId || a.deskId === desk.id);
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  const shape = useRef('');
  useLayoutEffect(() => {
    const el = scroller.current!;
    if (pinned.current) el.scrollTop = el.scrollHeight;
  }, [desk.chat, draft?.text, mine.length]);
  useEffect(() => { pinned.current = true; }, [desk.id]);
  // Another layout or window size gives the chat another shape, and moves it too. The newest message stays in sight.
  useEffect(() => {
    const el = scroller.current!;
    const watch = new ResizeObserver(() => { shape.current = `${el.clientWidth} ${el.clientHeight}`; if (pinned.current) el.scrollTop = el.scrollHeight; });
    watch.observe(el);
    watch.observe(el.firstElementChild!);
    return () => watch.disconnect();
  }, []);

  const groups: (ChatItem | ChatItem[])[] = [];
  for (const item of desk.chat) {
    const last = groups[groups.length - 1];
    if (item.role !== 'tool') groups.push(item);
    else if (Array.isArray(last)) last.push(item);
    else groups.push([item]);
  }
  return (
    <div className="chat">
      <div className="messages" ref={scroller} onScroll={(e) => { const el = e.currentTarget, now = `${el.clientWidth} ${el.clientHeight}`; if (shape.current === now) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        <div className="flow">
          {groups.map((g) => Array.isArray(g) ? <Tools key={g[0].id} items={g} /> : <div key={g.id} className={`msg ${g.role}`}>{g.role === 'assistant' ? <Markdown text={g.text} /> : g.text}{g.files && <small className="sent">{g.files.join(', ')}</small>}</div>)}
          {draft && <div className="msg assistant"><Markdown text={draft.text} /></div>}
          {desk.state === 'working' && !draft && !desk.chat.some((c) => c.tool?.status === 'running') && <p className="thinking">Thinking</p>}
          {mine.map((a, i) => <ApprovalCard key={a.id} a={a} place={i} />)}
        </div>
      </div>
      <Composer desk={desk} onNeedProvider={onNeedProvider} />
    </div>
  );
}
