import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AccountConfig, AccountEnv, Limits, McpServerConfig, ProviderConfig } from '../shared/types';
import { usd } from './format';
import { Recordings } from './recordings';
import { call, useAction, useApp } from './store';
import { setTheme, themeChoice, type ThemeChoice } from './theme';

const uid = (kind: string) => `${kind}_${crypto.randomUUID().slice(0, 8)}`;
const Field = ({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) => <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;

/** Buttons must not sit in a label, or a click on the text presses the first one. */
const Group = ({ label, children }: { label: string; children: ReactNode }) => <div className="field" role="group" aria-label={label}><span>{label}</span>{children}</div>;

const CREDENTIALS: Record<string, string> = { apiKey: 'API key', secret: 'Secret', password: 'API passphrase', uid: 'User ID', walletAddress: 'Wallet address', privateKey: 'Private key of an API or agent wallet', token: 'Token', twofa: 'Two-factor secret' };

export function ProviderForm({ onSaved }: { onSaved: () => void }) {
  const [presets, setPresets] = useState<any[]>([]);
  const [preset, setPreset] = useState<any>();
  const [key, setKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [models, setModels] = useState<string[]>();
  const { run, error, busy } = useAction();
  useEffect(() => void call('presets').then(setPresets), []);
  const choose = (p: any) => {
    setPreset(p);
    setBaseUrl(p.baseUrl ?? '');
    setModel(p.model);
    setModels(undefined);
  };
  const config = (): ProviderConfig => ({ id: preset.id === 'custom' ? uid('ai') : preset.id, name: preset.name, kind: preset.kind, baseUrl: baseUrl || undefined, model: model.trim() });
  const check = () => run(async () => {
    const r = await call('listModels', { provider: config(), key });
    if (r.error) throw new Error(r.error);
    setModels(r.models);
    if (!model && r.models[0]) setModel(r.models[0]);
  });
  if (!preset) return <div className="choices">{presets.map((p) => <button key={p.id} onClick={() => choose(p)}><b>{p.name}</b><small>{p.local ? 'Free, private, runs here' : p.id === 'openrouter' ? 'One key for hundreds of models' : p.id === 'custom' ? 'Any server with a chat API' : 'Your own API key'}</small></button>)}</div>;
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        if (!models) {
          const r = await call('listModels', { provider: config(), key });
          if (r.error) throw new Error(r.error);
          setModels(r.models);
          if (!model) return setModel(r.models[0] ?? '');
        }
        await call('saveProvider', { provider: config(), secrets: { apiKey: key } });
        onSaved();
      });
    }}>
      <div className="bar"><h4>{preset.name}</h4><button type="button" className="link" onClick={() => setPreset(undefined)}>Choose another</button></div>
      {(preset.id === 'custom' || preset.local) && <Field label="Address"><input required value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://host/v1" /></Field>}
      {!preset.local && <Field label="API key" hint={<>{preset.keyUrl && <a href={preset.keyUrl} target="_blank" rel="noreferrer">Get a key</a>} Encrypted by your computer and sent only to {preset.name}.</>}><input type="password" autoComplete="off" required={preset.id !== 'custom'} value={key} onChange={(e) => setKey(e.target.value)} /></Field>}
      <Field label="Model" hint={models ? `${models.length} models available` : <button type="button" className="link" onClick={() => void check()}>List the models I can use</button>}><input list="models" value={model} onChange={(e) => setModel(e.target.value)} placeholder="Leave empty to see the list" /><datalist id="models">{models?.map((m) => <option key={m} value={m} />)}</datalist></Field>
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Checking the key' : model ? 'Use this AI' : 'List models'}</button>
    </form>
  );
}

function Providers() {
  const { settings } = useApp();
  const [adding, setAdding] = useState(!settings.providers.length);
  return (
    <>
      <p>The AI runs on the account you choose. It sees market data, your balances and this chat. It never sees your exchange keys.</p>
      {settings.providers.map((p) => (
        <div className="item" key={p.id}><div><b>{p.name}</b><small>{p.model}</small></div><span className="grow" />{p.id === settings.activeProvider ? <span className="tag">In use</span> : <button onClick={() => void call('useProvider', { id: p.id })}>Use</button>}</div>
      ))}
      {adding ? <ProviderForm onSaved={() => setAdding(false)} /> : <button onClick={() => setAdding(true)}>Add or change an AI</button>}
    </>
  );
}

const PAPER: Limits = { mode: 'auto', maxOrderUsd: 5000, maxDailyUsd: 1_000_000, maxDailyLossUsd: 2000, maxOrdersPerMinute: 60, allowedSymbols: [] };
const REAL: Limits = { mode: 'ask', maxOrderUsd: 25, maxDailyUsd: 250, maxDailyLossUsd: 25, maxOrdersPerMinute: 10, allowedSymbols: [] };

function AccountForm({ old, onDone }: { old?: AccountConfig; onDone: () => void }) {
  const [ids, setIds] = useState<{ crypto: string[]; prediction: string[] }>();
  const [exchange, setExchange] = useState(old?.exchange ?? '');
  const [needs, setNeeds] = useState<{ fields: string[]; sandbox: boolean; demo: boolean }>();
  const [env, setEnv] = useState<AccountEnv>(old?.env ?? 'paper');
  const [name, setName] = useState(old?.name ?? '');
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [start, setStart] = useState('10000');
  const [limits, setLimits] = useState<Limits>(old?.limits ?? PAPER);
  const [symbols, setSymbols] = useState(old?.limits.allowedSymbols.join(', ') ?? '');
  const { run, error, busy } = useAction();
  useEffect(() => void call('exchanges').then(setIds), []);
  const known = ids && [...ids.crypto, ...ids.prediction].includes(exchange);
  useEffect(() => {
    setNeeds(undefined);
    if (known) void call('credentials', { exchange }).then(setNeeds);
  }, [exchange, known]);
  const pickEnv = (e: AccountEnv) => {
    setEnv(e);
    if (!old) setLimits(e === 'paper' ? PAPER : REAL);
  };
  const number = (key: keyof Limits, label: string, hint: string) => <Field label={label} hint={hint}><input className="num" inputMode="decimal" value={String(limits[key])} onChange={(e) => setLimits({ ...limits, [key]: e.target.value })} /></Field>;
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        const account: AccountConfig = { ...old, id: old?.id ?? uid('acct'), name: name.trim() || `${exchange} ${env}`, exchange, env, limits: { ...limits, allowedSymbols: symbols.split(',').map((s) => s.trim()).filter(Boolean) }, ...(env === 'paper' && !old && { paperStart: { USDT: Number(start) || 10_000 } }) };
        const filled = Object.values(secrets).some(Boolean);
        const view = await call('saveAccount', { account, secrets: env !== 'paper' && filled ? secrets : undefined });
        if (view?.error) throw new Error(`Saved, but the exchange answered: ${view.error}`);
        onDone();
      });
    }}>
      <h4>{old ? old.name : 'New account'}</h4>
      {!old && <Field label="Exchange or prediction market" hint={ids && `${ids.crypto.length} exchanges and ${ids.prediction.length} prediction markets`}><input autoFocus list="exchanges" value={exchange} onChange={(e) => setExchange(e.target.value.trim().toLowerCase())} placeholder="binance" /><datalist id="exchanges">{ids && [...ids.crypto, ...ids.prediction].map((e) => <option key={e} value={e} />)}</datalist></Field>}
      {needs && !old && (
        <Group label="Money">
          <div className="segments wide">{([['paper', 'Paper'], ...(needs.sandbox ? [['sandbox', 'Testnet']] : []), ...(needs.demo ? [['demo', 'Demo']] : []), ['live', 'Real money']] as [AccountEnv, string][]).map(([id, label]) => <button type="button" key={id} aria-pressed={env === id} onClick={() => pickEnv(id)}>{label}</button>)}</div>
          <small>{env === 'paper' ? 'Live prices from the exchange, simulated money. No key needed.' : env === 'live' ? 'Create a key that can read and trade but not withdraw, and limit it to your IP address if the exchange allows.' : `Uses keys from the ${env === 'demo' ? 'demo trading' : 'testnet'} site of the exchange. No real money.`}</small>
        </Group>
      )}
      {env !== 'paper' && needs?.fields.map((f) => <Field key={f} label={CREDENTIALS[f] ?? f}><input type="password" autoComplete="off" required={!old} placeholder={old ? 'Unchanged' : ''} value={secrets[f] ?? ''} onChange={(e) => setSecrets({ ...secrets, [f]: e.target.value.trim() })} /></Field>)}
      {env === 'paper' && !old && needs && <Field label="Starting USDT"><input className="num" inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} /></Field>}
      {(needs || old) && (
        <>
          <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder={`${exchange} ${env}`} /></Field>
          <h4>Limits only you can change</h4>
          <Group label="Orders from the AI and its strategies"><div className="segments wide"><button type="button" aria-pressed={limits.mode === 'ask'} onClick={() => setLimits({ ...limits, mode: 'ask' })}>Ask me every time</button><button type="button" aria-pressed={limits.mode === 'auto'} onClick={() => setLimits({ ...limits, mode: 'auto' })}>Automatic within limits</button></div></Group>
          <div className="pair">{number('maxOrderUsd', 'Largest order, $', 'Per order')}{number('maxDailyUsd', 'Traded per day, $', 'All orders together')}</div>
          <div className="pair">{number('maxDailyLossUsd', 'Stop after losing, $', 'Since midnight UTC')}{number('maxOrdersPerMinute', 'Orders a minute', 'Stops a runaway strategy')}</div>
          <Field label="Only these markets" hint="Empty allows all. For example BTC/USDT, ETH/*"><input value={symbols} onChange={(e) => setSymbols(e.target.value)} /></Field>
        </>
      )}
      {error && <p className="error">{error}</p>}
      <div className="bar"><button className="primary" disabled={busy || !needs}>{busy ? 'Connecting' : 'Save account'}</button><button type="button" onClick={onDone}>Close</button></div>
    </form>
  );
}

function Accounts() {
  const { settings, accounts } = useApp();
  const [edit, setEdit] = useState<AccountConfig | 'new'>();
  const [vault, setVault] = useState<{ persistent: boolean; problem?: string }>();
  const [removing, setRemoving] = useState<string>();
  useEffect(() => void window.harness.vault().then(setVault), []);
  if (edit) return <AccountForm old={edit === 'new' ? undefined : edit} onDone={() => setEdit(undefined)} />;
  return (
    <>
      <p>Exchange keys are encrypted by this computer’s keychain and used only by the trading engine on this machine. The AI has no way to read them, and the app has no way to withdraw.</p>
      {vault?.problem && <p className="warn">{vault.problem}</p>}
      {settings.accounts.map((a) => {
        const view = accounts.find((v) => v.id === a.id);
        return (
          <div className="item" key={a.id}>
            <div><b>{a.name}</b><small>{a.exchange}, {a.env === 'live' ? 'real money' : a.env}, {a.limits.mode === 'ask' ? 'asks every time' : 'automatic'}, up to {usd(a.limits.maxOrderUsd, 0)} an order</small>{view?.error && <small className="down">{view.error}</small>}</div>
            <span className="grow" /><span className="num">{view && usd(view.equityUsd)}</span>
            <button onClick={() => setEdit(a)}>Edit</button>
            {removing === a.id ? <button className="danger" onClick={() => void call('removeAccount', { id: a.id })}>Really remove</button> : <button onClick={() => setRemoving(a.id)}>Remove</button>}
          </div>
        );
      })}
      <button className="primary" onClick={() => setEdit('new')}>Add an account</button>
    </>
  );
}

function McpServers() {
  const { mcp, settings } = useApp();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [secret, setSecret] = useState('');
  const { run, error, busy } = useAction();
  return (
    <>
      <p>MCP servers give the AI more to read and do, such as news feeds, on-chain data or your own tools. What they return is treated as outside text: after reading it, the AI needs your approval for every real-money order it places itself.</p>
      {mcp.map((m) => <div className="item" key={m.id}><div><b>{m.name}</b><small>{m.url ?? [m.command, ...(m.args ?? [])].join(' ')}</small>{m.error && <small className="down">{m.error}</small>}</div><span className="grow" /><small className="muted">{m.status === 'ready' ? `${m.tools} tools${m.events.length ? `, ${m.events.length} events` : ''}` : m.status}</small><button onClick={() => void call('saveMcp', { servers: settings.mcp.filter((s) => s.id !== m.id) })}>Remove</button></div>)}
      {!adding ? <button onClick={() => setAdding(true)}>Add a server</button> : (
        <form onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const url = /^https?:\/\//.test(target.trim());
            const [command, ...args] = (target.match(/"[^"]*"|\S+/g) ?? []).map((s) => s.replace(/^"|"$/g, ''));
            const server: McpServerConfig = { id: uid('mcp'), name: name.trim(), ...(url ? { url: target.trim() } : { command, args }) };
            const secrets = Object.fromEntries(secret.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const at = l.indexOf('='); if (at < 1) throw new Error('Write each secret as NAME=value'); return [l.slice(0, at), l.slice(at + 1)]; }));
            await call('saveMcp', { servers: [...settings.mcp, server], id: server.id, secrets: Object.keys(secrets).length ? secrets : undefined });
            setAdding(false); setName(''); setTarget(''); setSecret('');
          });
        }}>
          <Field label="Name"><input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Crypto news" /></Field>
          <Field label="Address or command" hint="A command runs a program on this computer with your permissions. Add only servers you trust."><input required value={target} onChange={(e) => setTarget(e.target.value)} placeholder="https://… or npx -y some-mcp-server" /></Field>
          <Field label="Secrets, one NAME=value per line" hint="Sent as headers to an address, or as environment variables to a command."><textarea rows={2} value={secret} onChange={(e) => setSecret(e.target.value)} /></Field>
          {error && <p className="error">{error}</p>}
          <div className="bar"><button className="primary" disabled={busy}>{busy ? 'Connecting' : 'Add server'}</button><button type="button" onClick={() => setAdding(false)}>Cancel</button></div>
        </form>
      )}
    </>
  );
}

function General() {
  const { settings, playbooks } = useApp();
  const [theme, choose] = useState(themeChoice());
  const { look } = useApp().settings;
  const [wakes, setWakes] = useState(String(settings.maxWakesPerHour));
  return (
    <>
      <Group label="Appearance"><div className="segments wide">{(['dark', 'light', 'system'] as ThemeChoice[]).map((t) => <button type="button" key={t} aria-pressed={!look && theme === t} onClick={() => { setTheme(t); choose(t); if (look) void call('clearLook'); }}>{t === 'dark' ? 'Dark' : t === 'light' ? 'Light' : 'Follow system'}</button>)}</div>{look && <small>The AI's look “{look.name}” is on. Choose one of these to leave it.</small>}</Group>
      <Field label="Times an hour the AI may wake itself" hint="Watches can start the AI while you are away, and each wake uses your AI credit. Strategies do not count: they run without the AI."><input className="num" inputMode="numeric" value={wakes} onChange={(e) => setWakes(e.target.value)} onBlur={() => void call('saveWakes', { value: wakes })} /></Field>
      <h4>Playbooks</h4>
      <p className="muted">Instructions the AI reads when a task needs them. It can write new ones, and you can edit yours as text files.</p>
      <ul className="plain">{playbooks.map((p) => <li key={p.name}><b>{p.name}</b> {p.own && <span className="tag">Yours</span>}<small>{p.summary}</small></li>)}</ul>
      <button onClick={() => void window.harness.openData()}>Open the data folder</button>
    </>
  );
}

const TABS = { ai: ['AI', Providers], accounts: ['Accounts and limits', Accounts], mcp: ['MCP servers', McpServers], recordings: ['Recordings', () => <Recordings manage />], general: ['General', General] } as const;
export type SettingsTab = keyof typeof TABS;

export function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => { el.current?.showModal(); }, []);
  return <dialog ref={el} aria-label={label} onClose={onClose} onMouseDown={(e) => e.target === el.current && onClose()}>{children}</dialog>;
}

export function SettingsDialog({ tab, onClose }: { tab: SettingsTab; onClose: () => void }) {
  const [at, setAt] = useState(tab);
  const View = TABS[at][1];
  return (
    <Modal label="Settings" onClose={onClose}>
      <div className="settings">
        <nav><h2>Settings</h2>{(Object.keys(TABS) as SettingsTab[]).map((t) => <button key={t} aria-current={t === at ? 'page' : undefined} onClick={() => setAt(t)}>{TABS[t][0]}</button>)}<span className="grow" /><button onClick={onClose}>Close</button></nav>
        <div className="page"><View /></div>
      </div>
    </Modal>
  );
}
