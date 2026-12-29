import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Approval, ChatItem, Desk } from '../shared/types';
import { Markdown } from './format';
import { call, useAction, useApp } from './store';

/** A card that appears or moves under the cursor must not take a click meant for the one before it. */
const SETTLE_MS = 700;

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

export function Composer({ desk, big, onNeedProvider }: { desk: Desk; big?: boolean; onNeedProvider: (text: string) => void }) {
  const { settings } = useApp();
  const [text, setText] = useState('');
  const { run, error } = useAction();
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), [desk.id]);
  useLayoutEffect(() => {
    const el = box.current!;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 1, 220)}px`;
    el.style.overflowY = el.scrollHeight > 220 ? 'auto' : 'hidden';
  }, [text]);
  const send = () => {
    const clean = text.trim();
    if (!clean) return;
    if (!settings.activeProvider) return onNeedProvider(clean);
    void run(() => call('chat', { deskId: desk.id, text: clean })).then((ok) => ok && setText(''));
  };
  const working = desk.state === 'working' || desk.state === 'blocked';
  return (
    <form className={big ? "composer big" : "composer"} onSubmit={(e) => (e.preventDefault(), send())}>
      <textarea ref={box} rows={big ? 3 : 1} value={text} aria-label="Message" placeholder={big ? 'Describe a strategy, ask a question, or name something to watch' : working ? 'Add something while it works' : 'Ask, or tell it to change something'}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
      <div className="bar">
        <ProviderName />
        <span className="grow" />
        {working && !text.trim() ? <button type="button" onClick={() => void call('stopAgent', { deskId: desk.id })}>Stop</button> : <button className="primary" disabled={!text.trim()}>Send</button>}
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function ProviderName() {
  const { settings } = useApp();
  const p = settings.providers.find((x) => x.id === settings.activeProvider);
  if (!p) return <small className="muted">No AI chosen yet</small>;
  if (settings.providers.length === 1) return <small className="muted">{p.model}</small>;
  return <select className="quiet" aria-label="AI model" value={p.id} onChange={(e) => void call('useProvider', { id: e.target.value })}>{settings.providers.map((x) => <option key={x.id} value={x.id}>{x.model}</option>)}</select>;
}

export function Chat({ desk, onNeedProvider }: { desk: Desk; onNeedProvider: (text: string) => void }) {
  const { drafts, approvals } = useApp();
  const draft = drafts[desk.id];
  const mine = approvals.filter((a) => !a.deskId || a.deskId === desk.id);
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  useLayoutEffect(() => {
    const el = scroller.current!;
    if (pinned.current) el.scrollTop = el.scrollHeight;
  }, [desk.chat, draft?.text, mine.length]);
  useEffect(() => { pinned.current = true; }, [desk.id]);

  const groups: (ChatItem | ChatItem[])[] = [];
  for (const item of desk.chat) {
    const last = groups[groups.length - 1];
    if (item.role !== 'tool') groups.push(item);
    else if (Array.isArray(last)) last.push(item);
    else groups.push([item]);
  }
  return (
    <div className="chat">
      <div className="messages" ref={scroller} onScroll={(e) => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        <div className="flow">
          {groups.map((g) => Array.isArray(g) ? <Tools key={g[0].id} items={g} /> : <div key={g.id} className={`msg ${g.role}`}>{g.role === 'assistant' ? <Markdown text={g.text} /> : g.text}</div>)}
          {draft && <div className="msg assistant"><Markdown text={draft.text} /></div>}
          {desk.state === 'working' && !draft && !desk.chat.some((c) => c.tool?.status === 'running') && <p className="thinking">Thinking</p>}
          {mine.map((a, i) => <ApprovalCard key={a.id} a={a} place={i} />)}
        </div>
      </div>
      <Composer desk={desk} onNeedProvider={onNeedProvider} />
    </div>
  );
}
