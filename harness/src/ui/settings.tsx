import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { parseProxy, proxyLabel, proxyUses } from '../shared/proxy';
import { GUARD } from '../engine/guard';
import { ALWAYS_ON } from '../shared/hooks';
import { PANEL_ACCESS } from '../shared/access';
import { HEARTBEAT } from '../engine/heartbeat';
import type { AccountConfig, AccountEnv, Heartbeat, Limits, MemoryKind, McpServerConfig, PanelAccess, ProviderConfig, ProxyConfig } from '../shared/types';
import type { ModelInfo } from '../engine/agent/providers';
import { Logo } from './logo';
import { Recordings } from './recordings';
import { LookPage } from './look';
import { ago, usd, venue } from './format';
import { call, useAction, useApp, useUpdate } from './store';
import { setTheme, themeChoice, type ThemeChoice } from './theme';

declare const APP_VERSION: string;
const uid = (kind: string) => `${kind}_${crypto.randomUUID().slice(0, 8)}`;
export const Field = ({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) => <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;

/** Buttons must not sit in a label, or a click on the text presses the first one. */
export const Group = ({ label, children }: { label: string; children: ReactNode }) => <div className="field" role="group" aria-label={label}><span>{label}</span>{children}</div>;

const CREDENTIALS: Record<string, string> = { apiKey: 'API key', secret: 'Secret', password: 'API passphrase', uid: 'User ID', walletAddress: 'Wallet address', privateKey: 'Private key of an API or agent wallet', token: 'Token', twofa: 'Two-factor secret' };

/** Starting points on OpenRouter. The "latest" names always lead to the newest model of a family, so this list does not age. */
const PICKS: [string, string, string][] = [
  ['~deepseek/deepseek-flash-latest', 'DeepSeek Flash', 'Cheapest. Good for trying things out'],
  ['~anthropic/claude-haiku-latest', 'Claude Haiku', 'Low cost, quick'],
  ['~openai/gpt-luna-latest', 'GPT Luna', 'Low cost, quick'],
  ['~anthropic/claude-sonnet-latest', 'Claude Sonnet', 'Stronger at building strategies'],
  ['~anthropic/claude-opus-latest', 'Claude Opus', 'Strongest here, and the most expensive'],
];
const dollars = (v: number) => (v === 0 ? 'free' : `$${v > 0.0999 ? (Number.isInteger(v) ? v : v.toFixed(2)) : Number(v.toPrecision(2))}`);
const cost = (m: ModelInfo) => (m.input === undefined ? '' : m.input === 0 && !m.output ? 'Free' : `${dollars(m.input)} in, ${dollars(m.output!)} out`);

function ModelPicker({ models, value, onPick }: { models: ModelInfo[]; value: string; onPick: (id: string) => void }) {
  const [find, setFind] = useState('');
  const [sort, setSort] = useState<'new' | 'cheap'>('new');
  const priced = models.some((m) => m.input !== undefined);
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const total = (m: ModelInfo) => (m.input ?? 0) * 3 + (m.output ?? 0); // a desk reads far more than it writes
  const list = models.filter((m) => words.every((w) => `${m.id} ${m.name ?? ''}`.toLowerCase().includes(w)));
  if (sort === 'cheap') list.sort((a, b) => total(a) - total(b));
  const picks = PICKS.flatMap(([id, name, why]) => { const m = models.find((x) => x.id === id); return m ? [{ m, name, why }] : []; });
  return (
    <div className="picker">
      {picks.length > 0 && !find && <div className="picks">{picks.map(({ m, name, why }) => <button type="button" key={m.id} aria-pressed={value === m.id} onClick={() => onPick(m.id)}><b>{name}</b><small>{why}</small><small className="num">{cost(m)}</small></button>)}</div>}
      <div className="bar">
        <input aria-label="Search models" value={find} onChange={(e) => setFind(e.target.value)} placeholder={`Search ${models.length} models`} />
        {priced && <div className="segments" role="group" aria-label="Order"><button type="button" aria-pressed={sort === 'new'} onClick={() => setSort('new')}>Newest</button><button type="button" aria-pressed={sort === 'cheap'} onClick={() => setSort('cheap')}>Cheapest</button></div>}
      </div>
      <ul role="listbox" aria-label="Models">
        {list.slice(0, 200).map((m) => <li key={m.id} role="option" aria-selected={value === m.id}><button type="button" onClick={() => onPick(m.id)}><span>{m.name ?? m.id}{m.name && <small>{m.id}</small>}</span><small className="num">{cost(m)}</small></button></li>)}
        {!list.length && <li className="empty">No model matches. Models that cannot use tools are left out.</li>}
      </ul>
      {priced && <small className="muted">Prices are per million tokens, set by OpenRouter. The AI is only used when you write to it or a watch wakes it. Strategies run without it.</small>}
    </div>
  );
}

/** Sign in with ChatGPT: the browser does the sign-in, and this waits for it. Wording follows OpenAI's guidelines. */
function ChatGPTForm({ onSaved, onBack, old }: { onSaved: () => void; onBack?: () => void; old?: ProviderConfig }) {
  const { settings } = useApp();
  const { chatgpt } = settings;
  const [models, setModels] = useState<ModelInfo[]>();
  const [model, setModel] = useState(old?.model ?? settings.providers.find((p) => p.kind === 'chatgpt')?.model ?? '');
  const [waiting, setWaiting] = useState(false);
  const { run, error, busy } = useAction();
  const config = (): ProviderConfig => ({ ...old, id: 'chatgpt', name: 'ChatGPT subscription', kind: 'chatgpt', model });
  const list = () => run(async () => {
    const r = await call('listModels', { provider: config() });
    if (r.error) throw new Error(r.error);
    setModels(r.models);
    if (!r.models.some((m: ModelInfo) => m.id === model)) setModel(r.models[0]?.id ?? '');
  });
  useEffect(() => { if (chatgpt?.signedIn) void list(); }, [chatgpt?.signedIn]);
  useEffect(() => () => void call('chatgptCancel').catch(() => {}), []);
  const connect = () => run(async () => {
    window.open(await call('chatgptStart'), '_blank', 'noreferrer');
    setWaiting(true);
    try {
      await call('chatgptFinished');
    } finally {
      setWaiting(false);
    }
  });
  const usage = <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Manage usage</a>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); void run(() => call('saveProvider', { provider: config() })).then((ok) => ok && onSaved()); }}>
      <div className="bar"><h4>ChatGPT subscription</h4>{onBack && <button type="button" className="link" onClick={onBack}>Choose another</button>}</div>
      {!chatgpt?.signedIn ? <>
        <p>Use your ChatGPT plan here instead of an API key. You sign in on OpenAI's page in your browser. This app can then use the plan, and cannot see your ChatGPT chats.</p>
        <p className="muted">Your plan's limits are shared with your other apps, and it uses more of them the more the AI works for you. You can set a limit for this app in ChatGPT.</p>
        {waiting
          ? <div className="bar"><p role="status">Waiting for you to finish in the browser</p><button type="button" onClick={() => void call('chatgptCancel')}>Cancel</button></div>
          : <button type="button" className="chatgpt" disabled={busy} onClick={() => void connect()}>Continue with ChatGPT</button>}
      </> : <>
        <p><b>You're using your ChatGPT plan.</b> What the AI does here counts toward it. {usage}</p>
        <div className="bar"><small className="muted">Signed in{chatgpt.account?.email ? ` as ${chatgpt.account.email}` : ''}</small><button type="button" className="link" disabled={busy} onClick={() => void run(async () => {
          const { confirmed } = await call('chatgptSignOut');
          setModels(undefined);
          if (!confirmed) throw new Error('You are signed out here, but OpenAI did not confirm it. You can also disconnect the app in ChatGPT, Settings.');
        })}>Sign out</button></div>
        {models ? <Group label={model ? `Model: ${model}` : 'Choose a model'}><ModelPicker models={models} value={model} onPick={setModel} /></Group> : busy && <p className="muted">Loading your models</p>}
        <button className="primary" disabled={busy || !model || !models}>Use this AI</button>
      </>}
      {error && <p className="error">{error}</p>}
    </form>
  );
}

/** Part of the model's space stays free for its answer and one more round of results. */
const roomFor = (context?: number) => context && Math.min(120_000, Math.floor(context * 0.7));

export function ProviderForm({ onSaved, old }: { onSaved: () => void; old?: ProviderConfig }) {
  const [presets, setPresets] = useState<any[]>([]);
  const [preset, setPreset] = useState<any>(old && { ...old, local: false });
  const [key, setKey] = useState('');
  const [baseUrl, setBaseUrl] = useState(old?.baseUrl ?? '');
  const [model, setModel] = useState(old?.model ?? '');
  const [models, setModels] = useState<ModelInfo[]>();
  const { run, error, busy } = useAction();
  const { settings } = useApp();
  useEffect(() => void call('presets').then((all) => {
    setPresets(all);
    if (old) setPreset({ ...all.find((p: any) => p.id === old.id), ...old });
  }), []);
  // OpenRouter publishes its list, so it can be shown before there is a key.
  const open = preset?.id === 'openrouter';
  const stored = settings.providers.some((p) => p.id === preset?.id);
  useEffect(() => {
    if (preset && !models && (open || old)) void check();
  }, [preset?.id]);
  const choose = (p: any) => {
    setPreset(p);
    setBaseUrl(p.baseUrl ?? '');
    setModel(settings.providers.find((x) => x.id === p.id)?.model ?? p.model);
    setModels(undefined);
  };
  const config = (): ProviderConfig => ({ ...old, id: old?.id ?? (preset.id === 'custom' ? uid('ai') : preset.id), name: preset.name, kind: preset.kind, baseUrl: baseUrl || undefined, model: model.trim(), contextLimit: roomFor(models?.find((m) => m.id === model.trim())?.context) });
  const read = async () => {
    const r = await call('listModels', { provider: config(), key: key || undefined });
    if (r.error) throw new Error(r.error);
    setModels(r.models);
    return r.models as ModelInfo[];
  };
  const check = () => run(async () => {
    const found = await read();
    if (!model && !open && found[0]) setModel(found[0].id);
  });
  if (!preset) return <div className="choices">{presets.map((p) => <button key={p.id} onClick={() => choose(p)}><b>{p.name}</b><small>{p.local ? 'Free, private, runs here' : p.kind === 'chatgpt' ? 'Use the plan you already pay for. No API key' : p.id === 'openrouter' ? 'One key for hundreds of models, from very cheap to the strongest' : p.id === 'custom' ? 'Any server with a chat API' : 'Your own API key'}</small></button>)}</div>;
  if (preset.kind === 'chatgpt') return <ChatGPTForm old={old} onSaved={onSaved} onBack={old ? undefined : () => setPreset(undefined)} />;
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        if (!models) {
          const found = await read();
          if (!model) return setModel(found[0]?.id ?? '');
        }
        if (open && key) {
          const r = await call('checkKey', { provider: config(), key });
          if (r.error) throw new Error(r.error);
        }
        await call('saveProvider', { provider: config(), secrets: key || !stored ? { apiKey: key } : undefined });
        onSaved();
      });
    }}>
      <div className="bar"><h4>{preset.name}</h4>{!old && <button type="button" className="link" onClick={() => setPreset(undefined)}>Choose another</button>}</div>
      {(preset.id === 'custom' || preset.local) && <Field label="Address"><input required value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://host/v1" /></Field>}
      {!preset.local && <Field label="API key" hint={<>{preset.keyUrl && <a href={preset.keyUrl} target="_blank" rel="noreferrer">Get a key</a>} Encrypted by your computer and sent only to {preset.name}.</>}><input type="password" autoComplete="off" required={preset.id !== 'custom' && !stored && !old} placeholder={stored ? 'Unchanged' : ''} value={key} onChange={(e) => setKey(e.target.value)} /></Field>}
      {models && models.length > 1
        ? <Group label={model ? `Model: ${model}` : 'Choose a model'}><ModelPicker models={models} value={model} onPick={setModel} /></Group>
        : <Field label="Model" hint={open ? 'Loading the list of models' : <button type="button" className="link" onClick={() => void check()}>List the models I can use</button>}><input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Leave empty to see the list" /></Field>}
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy || (open && !model)}>{busy ? 'Checking' : model || open ? 'Use this AI' : 'List models'}</button>
    </form>
  );
}

function Providers() {
  const { settings } = useApp();
  const [adding, setAdding] = useState<ProviderConfig | boolean>(!settings.providers.length);
  return (
    <>
      <p>The AI runs on the account you choose. It sees market data, your balances and this chat. It never sees your exchange keys.</p>
      {settings.providers.map((p) => (
        <div className="item" key={p.id}><div><b>{p.name}</b><small>{p.model}</small></div><span className="grow" />{p.id === settings.activeProvider ? <span className="tag">In use</span> : <button onClick={() => void call('useProvider', { id: p.id })}>Use</button>}<button onClick={() => setAdding(p)}>Change model</button></div>
      ))}
      {adding ? <ProviderForm key={adding === true ? 'new' : (adding as ProviderConfig).id} old={adding === true ? undefined : (adding as ProviderConfig)} onSaved={() => setAdding(false)} /> : <button onClick={() => setAdding(true)}>Add another AI</button>}
    </>
  );
}

const PAPER: Limits = { mode: 'auto', maxOrderUsd: 5000, maxDailyUsd: 1_000_000, maxDailyLossUsd: 2000, maxOrdersPerMinute: 60, maxLeverage: 10, allowedSymbols: [] };
const REAL: Limits = { mode: 'ask', maxOrderUsd: 25, maxDailyUsd: 250, maxDailyLossUsd: 25, maxOrdersPerMinute: 10, maxLeverage: 3, allowedSymbols: [] };

/** Everywhere a proxy can be chosen, a direct connection can be too. */
function ProxyPick({ label, hint, value, inherit, onPick }: { label: string; hint?: string; value?: string; inherit?: string; onPick: (id?: string) => void }) {
  const { proxies = [] } = useApp().settings;
  return (
    <Field label={label} hint={hint}>
      <select value={value ?? ''} onChange={(e) => onPick(e.target.value || undefined)}>
        <option value="">{inherit ?? 'No proxy'}</option>
        {inherit && <option value="none">No proxy</option>}
        {proxies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </Field>
  );
}

/** The limits of an account. `needs` marks the one that stood in the way. */
export function LimitFields({ limits, onChange, needs, account }: { limits: Limits; onChange: (l: Limits) => void; needs?: keyof Limits; account?: string }) {
  const [symbols, setSymbols] = useState(limits.allowedSymbols.join(', '));
  const mark = (key: keyof Limits, field: ReactNode) => <div className={needs === key ? 'marked' : undefined}>{field}</div>;
  const number = (key: keyof Limits, label: string, hint: string) => mark(key, <Field label={label} hint={hint}><input className="num" inputMode="decimal" value={String(limits[key] ?? 0)} onChange={(e) => onChange({ ...limits, [key]: e.target.value })} /></Field>);
  return (
    <>
      {mark('mode', <Group label="Orders from the AI and its strategies"><div className="segments wide"><button type="button" aria-pressed={limits.mode === 'ask'} onClick={() => onChange({ ...limits, mode: 'ask' })}>Ask me every time</button><button type="button" aria-pressed={limits.mode === 'auto'} onClick={() => onChange({ ...limits, mode: 'auto' })}>Automatic within limits</button></div></Group>)}
      <div className="pair">{number('maxOrderUsd', 'Largest order, $', 'Per order')}{number('maxDailyUsd', 'Traded per day, $', 'All orders together')}</div>
      <div className="pair">{number('maxDailyLossUsd', 'Stop after losing, $', 'Since midnight UTC. Opens nothing new until the next day')}{number('maxOrdersPerMinute', 'Orders a minute', 'Stops a runaway strategy')}</div>
      {number('totalLossUsd', 'Close everything after losing, $', 'In total, since you turned it on. It closes all contracts, sells the coins the app bought and stops the strategies. 0 is off')}
      {account && <LossCountLine account={account} />}
      {number('maxLeverage', 'Largest leverage', 'For futures and borrowing. 1 turns it off')}
      {mark('allowedSymbols', <Field label="Only these markets" hint="Empty allows all. For example BTC/USDT, ETH/*"><input value={symbols} onChange={(e) => { setSymbols(e.target.value); onChange({ ...limits, allowedSymbols: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) }); }} /></Field>)}
    </>
  );
}

/** Where the total-loss stop stands. A withdrawal looks like a loss to it, so the user can start the count again. */
function LossCountLine({ account }: { account: string }) {
  const { settings, accounts } = useApp();
  const { run, error, busy } = useAction();
  const { totalLossUsd, lossCount: c } = settings.accounts.find((a) => a.id === account)?.limits ?? {};
  if (!totalLossUsd) return null;
  const now = accounts.find((v) => v.id === account);
  const down = c && now && !now.error ? c.from - now.equityUsd : undefined;
  return (
    <div className="losscount">
      {!c && <p className="muted">The count starts once the account holds more than {usd(totalLossUsd, 0)}.</p>}
      {c && !c.hit && <p className="muted">Counted from {usd(c.from)} on {new Date(c.since).toLocaleString()}.{down !== undefined && ` ${down >= 0.01 ? `Down ${usd(down)}` : down <= -0.01 ? `Up ${usd(-down)}` : 'No change'} since then.`} After a deposit or a withdrawal, start the count again.</p>}
      {c?.hit && <p className="error">Reached on {new Date(c.hit.time).toLocaleString()}, {usd(c.hit.lostUsd)} down. {c.hit.done ? 'Everything was closed.' : 'Closing everything now.'} Nothing new is opened until you start the count again.</p>}
      {c && <button type="button" disabled={busy} onClick={() => void run(() => call('restartLossCount', { id: account }))}>{c.hit ? 'Allow trading and count from now' : 'Count again from now'}</button>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** What a paper account can start with. X-Perps, the contracts of OKX Europe, need dollars. */
const STARTS = ['USDT', 'USDC', 'USD', 'EUR'];

function AccountForm({ old, onDone }: { old?: AccountConfig; onDone: () => void }) {
  const [ids, setIds] = useState<{ crypto: string[]; prediction: string[] }>();
  const [exchange, setExchange] = useState(old?.exchange ?? '');
  const [needs, setNeeds] = useState<{ fields: string[]; sandbox: boolean; demo: boolean }>();
  const [env, setEnv] = useState<AccountEnv>(old?.env ?? 'paper');
  const [name, setName] = useState(old?.name ?? '');
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [start, setStart] = useState('10000');
  const [picked, setCoin] = useState<string>();
  const coin = picked ?? (exchange === 'myokx' ? 'USD' : 'USDT');
  const [limits, setLimits] = useState<Limits>(old?.limits ?? PAPER);
  const { proxies, exchangeProxy } = useApp().settings;
  const [proxy, setProxy] = useState(old?.proxy);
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
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        const account: AccountConfig = { ...old, proxy: env === 'paper' ? undefined : proxy, id: old?.id ?? uid('acct'), name: name.trim() || `${exchange} ${env}`, exchange, env, limits, ...(env === 'paper' && !old && { paperStart: { [coin]: Number(start) || 10_000 } }) };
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
      {env === 'paper' && !old && needs && <div className="pair"><Field label="Starting with"><input className="num" inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} /></Field><Field label="Currency" hint={exchange === 'myokx' ? 'X-Perps settle in USD' : undefined}><select value={coin} onChange={(e) => setCoin(e.target.value)}>{STARTS.map((c) => <option key={c}>{c}</option>)}</select></Field></div>}
      {(needs || old) && (
        <>
          {env !== 'paper' && Boolean(proxies?.length) && <ProxyPick label="Proxy" value={proxy} onPick={setProxy} inherit={`Same as all exchanges (${proxies!.find((p) => p.id === exchangeProxy)?.name ?? 'no proxy'})`} hint="For this account's orders and balances. If its key only works from certain IP addresses, allow the address of the proxy." />}
          <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder={`${exchange} ${env}`} /></Field>
          <h4>Limits only you can change</h4>
          <LimitFields limits={limits} onChange={setLimits} account={old?.id} />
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
  const [vault, setVault] = useState<{ persistent: boolean; problem?: string; bare?: boolean }>();
  const [removing, setRemoving] = useState<string>();
  useEffect(() => void window.harness.vault().then(setVault), []);
  if (edit) return <AccountForm old={edit === 'new' ? undefined : edit} onDone={() => setEdit(undefined)} />;
  return (
    <>
      <p>Exchange keys are encrypted by this computer’s keychain and used only by the trading engine on this machine. The AI has no way to read them, and the app has no way to withdraw.</p>
      {vault?.problem && <p className="warn">{vault.problem}</p>}
      {vault?.bare && <p className="warn">Linux does not let this AppImage use the sandbox around its windows, one of the layers that keep web content away from the rest of the computer. On Ubuntu and Debian, install the .deb instead, which keeps it.</p>}
      {settings.accounts.map((a) => {
        const view = accounts.find((v) => v.id === a.id);
        return (
          <div className="item" key={a.id}>
            <div><b>{a.name}</b><small>{a.exchange}, {a.env === 'live' ? 'real money' : a.env}, {a.limits.mode === 'ask' ? 'asks every time' : 'automatic'}, up to {usd(a.limits.maxOrderUsd, 0)} an order{a.limits.totalLossUsd ? `, closes everything after losing ${usd(a.limits.totalLossUsd, 0)}` : ''}</small>{a.limits.lossCount?.hit && <small className="down">The total-loss stop was reached. Edit the account to trade again.</small>}{view?.error && <small className="down">{view.error}</small>}</div>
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

type Tried = { exchange: string; ms?: number; live?: boolean; error?: string }[];

function ProxyForm({ old, onDone }: { old?: ProxyConfig; onDone: () => void }) {
  const [name, setName] = useState(old?.name ?? '');
  const [url, setUrl] = useState(old?.url ?? '');
  const [user, setUser] = useState(old?.user ?? '');
  const [password, setPassword] = useState('');
  const { run, error, busy } = useAction();
  const first = !useApp().settings.proxies?.length;
  /** An address pasted with its user name and password fills all three boxes. */
  const split = () => {
    try {
      const p = parseProxy(url);
      setUrl(p.url);
      if (p.user) setUser(p.user);
      if (p.password) setPassword(p.password);
    } catch {
      // Said when saving.
    }
  };
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        const p = parseProxy(url);
        const id = old?.id ?? uid('proxy');
        const secret = p.password ?? password;
        const login = p.user ?? user.trim();
        // Without a user name there is no password to keep. Otherwise an empty box means the saved one stays.
        await call('saveProxy', { proxy: { id, name, url: p.url, user: login }, secrets: !login ? { password: '' } : secret ? { password: secret } : undefined });
        if (first) await call('useProxy', { exchanges: id });
        onDone();
      });
    }}>
      <h4>{old ? old.name : 'New proxy'}</h4>
      <Field label="Address" hint="HTTP or HTTPS, with the port. You can paste one that includes the user name and password."><input autoFocus required value={url} onChange={(e) => setUrl(e.target.value)} onBlur={split} placeholder="http://host:8080" /></Field>
      <div className="pair"><Field label="User name" hint="If the proxy asks for one"><input autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} /></Field><Field label="Password" hint="Encrypted by your computer"><input type="password" autoComplete="off" placeholder={old?.user ? 'Unchanged' : ''} value={password} onChange={(e) => setPassword(e.target.value)} /></Field></div>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Frankfurt" /></Field>
      {error && <p className="error">{error}</p>}
      <div className="bar"><button className="primary" disabled={busy}>{busy ? 'Saving' : 'Save proxy'}</button><button type="button" onClick={onDone}>Cancel</button></div>
    </form>
  );
}

function Proxies() {
  const { settings } = useApp();
  const { proxies = [] } = settings;
  const [edit, setEdit] = useState<ProxyConfig | 'new'>();
  const [tried, setTried] = useState<Record<string, Tried | 'busy'>>({});
  const { run, error, busy } = useAction();
  if (edit) return <ProxyForm old={edit === 'new' ? undefined : edit} onDone={() => { setEdit(undefined); setTried({}); }} />;
  const test = (id: string) => void run(async () => {
    setTried((t) => ({ ...t, [id]: 'busy' }));
    const result = await call('testProxy', { id }).catch((e) => { setTried({}); throw e; });
    setTried((t) => ({ ...t, [id]: result }));
  });
  const say = (r: Tried[number]) => `${venue(r.exchange)}: ${r.error ?? `connected in ${(r.ms! / 1000).toFixed(1)} s${r.live === undefined ? '' : r.live ? ', live prices work' : ', but the proxy lets no live stream through. Prices will be asked for every few seconds instead'}`}`;
  return (
    <>
      <p>Send connections through an HTTP proxy, for example to trade from a fixed IP address. If a proxy stops working, whatever uses it stops too. It never goes around the proxy.</p>
      {proxies.map((p) => {
        const uses = proxyUses(settings, p.id);
        const t = tried[p.id];
        return (
          <div className="item" key={p.id}>
            <div><b>{p.name}</b><small>{p.user && `${p.user} at `}{proxyLabel(p)}. {uses.length ? `Used for ${uses.join(', ')}` : 'Not used yet'}</small>{Array.isArray(t) && t.map((r) => <small key={r.exchange} className={r.error ? 'down' : r.live === false ? 'warn' : 'up'}>{say(r)}</small>)}</div>
            <span className="grow" /><button disabled={busy} onClick={() => test(p.id)}>{t === 'busy' ? 'Testing' : 'Test'}</button><button onClick={() => setEdit(p)}>Edit</button><button onClick={() => void run(() => call('removeProxy', { id: p.id }))}>Remove</button>
          </div>
        );
      })}
      {error && <p className="error">{error}</p>}
      {proxies.length > 0 && <>
        <ProxyPick label="Exchanges" value={settings.exchangeProxy} onPick={(id) => void run(() => call('useProxy', { exchanges: id ?? null }))} hint="Market data and accounts. An account can use another one: edit it under Accounts and limits." />
        <ProxyPick label="Everything else" value={settings.otherProxy} onPick={(id) => void run(() => call('useProxy', { other: id ?? null }))} hint="AI, news, connectors, Telegram, updates and usage counts. This computer and your home network are always reached directly. Connectors that run as a program are given the proxy, password included, but may ignore it." />
      </>}
      <button className={proxies.length ? undefined : 'primary'} onClick={() => setEdit('new')}>Add a proxy</button>
      <p className="muted">The rules of an exchange about where you may trade from still apply.</p>
    </>
  );
}

const ACCESS: Record<PanelAccess['mode'], [string, string]> = {
  off: ['Blocked', 'No panel reaches the internet. They still get prices and your accounts from the app.'],
  sites: ['Allowed sites only', 'A panel reaches the sites below. When the AI needs another one, the app asks you first.'],
  all: ['Everything', 'Panels reach any website without asking. The AI writes their code and also reads news and web text from strangers, so a tricked panel could send out your balances, positions and orders. Allowed sites only is safer.'],
};
function PanelSites() {
  const { mode, sites } = useApp().settings.panelAccess ?? PANEL_ACCESS;
  const [site, setSite] = useState('');
  const { run, error, busy } = useAction();
  return (
    <>
      <p>The AI can build panels that show a video, a livestream or part of a website. You decide what they reach.</p>
      <Group label="Internet access for panels">
        <div className="segments">{(Object.keys(ACCESS) as PanelAccess['mode'][]).map((m) => <button key={m} aria-pressed={mode === m} disabled={busy} onClick={() => void run(() => call('panelAccess', { mode: m }))}>{ACCESS[m][0]}</button>)}</div>
        <small className={mode === 'all' ? 'warn' : undefined}>{ACCESS[mode][1]}</small>
      </Group>
      {mode === 'sites' && <>
        {sites.map((s) => <div className="item" key={s}><div><b>{s}</b><small>and everything under it</small></div><span className="grow" /><button disabled={busy} aria-label={`Remove ${s}`} onClick={() => void run(() => call('panelAccess', { remove: s }))}>Remove</button></div>)}
        {!sites.length && <p className="muted">No sites yet.</p>}
        <form className="bar" onSubmit={(e) => { e.preventDefault(); void run(async () => { await call('panelAccess', { add: site }); setSite(''); }); }}>
          <input aria-label="Website" value={site} onChange={(e) => setSite(e.target.value)} placeholder="youtube.com" /><button disabled={busy || !site.trim()}>Allow this site</button>
        </form>
      </>}
      {error && <p className="error">{error}</p>}
      <p className="muted">A site sees your IP address, or that of the proxy chosen for “Everything else”. An allowed site may load parts of itself from other addresses, as in a browser. This computer and your home network stay out of reach in every mode.</p>
    </>
  );
}

const NEWS = { name: 'Crypto news', url: 'https://cryptocurrency.cv/api/mcp' };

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
      {!adding && !mcp.some((m) => m.url === NEWS.url) && <div className="item"><div><b>{NEWS.name}</b> <span className="tag">Suggested</span><small>Headlines from many crypto outlets, whale transfers and events. Free, no account. Run by cryptocurrency.cv, not by us.</small></div><span className="grow" /><button disabled={busy} onClick={() => void run(() => call('saveMcp', { servers: [...settings.mcp, { ...NEWS, id: uid('mcp') }] }))}>{busy ? 'Connecting' : 'Connect'}</button></div>}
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

function Phone() {
  const { settings, telegram } = useApp();
  const t = settings.telegram;
  const [token, setToken] = useState('');
  const [note, setNote] = useState('');
  const { run, error, busy } = useAction();
  const link = `https://t.me/${t?.bot}?start=${telegram.code}`;
  const about = <p>Get alerts on your phone and approve or decline orders there, through a Telegram bot that belongs to you. This app talks to Telegram, and nothing can reach into your computer. Your exchange keys stay here. The messages, with order sizes and account names, pass through Telegram.</p>;
  if (!t) return (
    <form onSubmit={(e) => { e.preventDefault(); void run(() => call('saveTelegram', { secrets: { token: token.trim() } })).then((ok) => ok && setToken('')); }}>
      {about}
      <ol className="steps"><li>In Telegram, open <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">@BotFather</a> and send <code>/newbot</code>.</li><li>Choose any name. It answers with a token.</li><li>Paste the token here.</li></ol>
      <Field label="Bot token" hint="Encrypted by your computer. Anyone who has it can send messages as your bot, so keep it private."><input type="password" autoComplete="off" required value={token} onChange={(e) => setToken(e.target.value)} /></Field>
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Checking' : 'Connect the bot'}</button>
    </form>
  );
  const set = (change: object) => void run(() => call('saveTelegram', change));
  return (
    <>
      {about}
      <div className="item"><div><b>@{t.bot}</b><small>{t.user ? `Answers only to ${t.name}` : 'Waiting for you to press Start'}</small>{telegram.error && <small className="down">{telegram.error}</small>}</div><span className="grow" /><button onClick={() => void run(() => call('removeTelegram'))}>Disconnect</button></div>
      {!t.user && telegram.code && <><p>Open <a href={link} target="_blank" rel="noreferrer">your bot in Telegram</a> and press Start. On your phone, find <b>@{t.bot}</b> and send it this code:</p><p className="code num">{telegram.code}</p><p className="muted">The first account to send this code is the only one the bot will ever listen to.</p></>}
      {t.user && <>
        <label className="check"><input type="checkbox" checked={t.alerts} onChange={(e) => set({ alerts: e.target.checked })} /><span>Send alerts<small>Everything that appears under Alerts</small></span></label>
        <label className="check"><input type="checkbox" checked={t.approvals} onChange={(e) => set({ approvals: e.target.checked })} /><span>Ask for approvals<small>With Approve and Decline buttons. Unanswered requests decline themselves after 10 minutes.</small></span></label>
        <p className="muted">This works while the app is running and your computer is awake.</p>
        <div className="bar"><button disabled={busy} onClick={() => void run(async () => { await call('testTelegram'); setNote('Sent. It should arrive in a few seconds.'); })}>Send a test message</button>{note && <small className="muted">{note}</small>}</div>
      </>}
      {error && <p className="error">{error}</p>}
    </>
  );
}

/** What a count holds. usageEvent() in the engine sends exactly this. */
const COUNTED = 'Once a day it sends a random number made for this copy, the app version, and your system and chip type. Never your keys, accounts, orders, chats or markets.';

export function UsageQuestion({ onDone }: { onDone: () => void }) {
  const { run, error, busy } = useAction();
  const answer = (allowed: boolean) => void run(() => call('saveUsage', { allowed })).then((ok) => ok && onDone());
  return (
    <Modal label="Anonymous usage counts" onClose={onDone}>
      <div className="confirm">
        <h2>May this app count you, anonymously?</h2>
        <p>It tells us how many people use CCXT Harness, and on which systems. {COUNTED}</p>
        <p className="muted">The counts are kept by PostHog in the EU, without your internet address. You can change this in Settings, General.</p>
        {error && <p className="error">{error}</p>}
        <div className="bar"><button className="primary" disabled={busy} onClick={() => answer(true)}>Yes, count me</button><button disabled={busy} onClick={() => answer(false)}>No, send nothing</button></div>
      </div>
    </Modal>
  );
}

/** Restarting stops strategies, so with any running the button says so and asks once more. */
export function RestartToUpdate({ className }: { className?: string }) {
  const running = useApp().strategies.filter((s) => s.status === 'running').length;
  const update = useUpdate();
  const [sure, setSure] = useState(false);
  if (update?.phase !== 'ready') return null;
  const stops = `${running === 1 ? '1 strategy stops' : `${running} strategies stop`} until you start ${running === 1 ? 'it' : 'them'} again`;
  return (
    <>
      <button className={className} onClick={() => (running ? setSure(true) : void window.harness.update('restart'))}>Restart to update</button>
      {sure && <Modal label="Restart to update" onClose={() => setSure(false)}><div className="confirm"><h2>Restart now?</h2><p>{stops}. Open orders and positions stay on the exchange.</p><div className="bar"><button className="primary" onClick={() => void window.harness.update('restart')}>Restart</button><button onClick={() => setSure(false)}>Later</button></div></div></Modal>}
    </>
  );
}

function UpdateStatus() {
  const u = useUpdate();
  if (!u) return null;
  const text = {
    off: u.text, checking: 'Looking for a new version', downloading: `Downloading version ${u.version}, ${u.percent ?? 0}%`, failed: u.text,
    current: u.checked ? `This is the newest version. Checked ${ago(u.checked)}.` : 'Not checked yet.',
    ready: `Version ${u.version} is ready. It is installed when you quit or restart.`, manual: `Version ${u.version} is out. ${u.text}`,
  }[u.phase];
  return (
    <>
      <h4>Updates</h4>
      {u.phase !== 'off' && <label className="check"><input type="checkbox" checked={u.auto} onChange={(e) => void window.harness.update('auto', e.target.checked)} /><span>Update automatically<small>Downloads new versions in the background, and installs them when you quit the app</small></span></label>}
      <p className={u.phase === 'failed' ? 'error' : 'muted'} role="status">{text}</p>
      {u.notes && ['downloading', 'ready', 'manual'].includes(u.phase) && <p className="notes">{u.notes}</p>}
      {u.phase !== 'off' && <div className="bar"><RestartToUpdate className="primary" />{u.phase === 'manual' && u.page && <a className="button" href={u.page} target="_blank" rel="noreferrer">Open the download page</a>}<button disabled={u.phase === 'checking' || u.phase === 'downloading'} onClick={() => void window.harness.update('check')}>Check now</button></div>}
    </>
  );
}

function General() {
  const { settings, playbooks, countsUsage, custom } = useApp();
  const [theme, choose] = useState(themeChoice());
  const { look } = useApp().settings;
  const [wakes, setWakes] = useState(String(settings.maxWakesPerHour));
  return (
    <>
      {!custom && <Group label="Appearance"><div className="segments wide">{(['dark', 'light', 'system'] as ThemeChoice[]).map((t) => <button type="button" key={t} aria-pressed={!look && theme === t} onClick={() => { setTheme(t); choose(t); if (look) void call('clearLook'); }}>{t === 'dark' ? 'Dark' : t === 'light' ? 'Light' : 'Follow system'}</button>)}</div>{look && <small>The AI's look “{look.name}” is on. Choose one of these to leave it.</small>}</Group>}
      <h4>While the app is open</h4>
      <label className="check"><input type="checkbox" checked={settings.keepAwake ?? true} onChange={(e) => void call('saveRunning', { awake: e.target.checked })} /><span>Keep the computer awake<small>So strategies, alerts and check-ins go on while you are away. The screen can still turn off. Closing the lid of a laptop puts it to sleep anyway, and on battery this uses more power</small></span></label>
      <Field label="Times an hour the AI may wake itself" hint="Watches can start the AI while you are away, and each wake uses your AI credit. Check-ins count too, so 0 also stops those. Strategies do not count: they run without the AI."><input className="num" inputMode="numeric" value={wakes} onChange={(e) => setWakes(e.target.value)} onBlur={() => void call('saveWakes', { value: wakes })} /></Field>
      <h4>Strategies</h4>
      <label className="check"><input type="checkbox" checked={settings.resumeStrategies ?? false} onChange={(e) => void call('saveRunning', { resume: e.target.checked })} /><span>Start running strategies again when the app opens<small>After a restart or an update, once prices and accounts answer. The market may have moved in between. Trading that was halted stays halted</small></span></label>
      <UpdateStatus />
      {countsUsage && <><h4>Privacy</h4><label className="check"><input type="checkbox" checked={settings.usage?.allowed ?? false} onChange={(e) => void call('saveUsage', { allowed: e.target.checked })} /><span>Send anonymous usage counts<small>{COUNTED} Turning this off deletes the random number.</small></span></label></>}
      <h4>Playbooks</h4>
      <p className="muted">Instructions the AI reads when a task needs them. It can write new ones, and you can edit yours as text files.</p>
      <ul className="plain">{playbooks.map((p) => <li key={p.name}><b>{p.name}</b> {p.own && <span className="tag">Yours</span>}<small>{p.summary}</small></li>)}</ul>
      <button onClick={() => void window.harness.openData()}>Open the data folder</button>
    </>
  );
}

const EVERY: [number, string][] = [[0, 'Never'], [60, 'Every hour'], [120, 'Every 2 hours'], [240, 'Every 4 hours'], [480, 'Every 8 hours'], [1440, 'Once a day']];

function CheckIns() {
  const h = useApp().settings.heartbeat ?? HEARTBEAT;
  const { run, error } = useAction();
  const save = (change: Partial<Heartbeat>) => void run(() => call('saveHeartbeat', { ...h, ...change }));
  return (
    <>
      <h4>Check-ins</h4>
      <p>The AI wakes by itself, looks at your positions, strategies and orders, and sends you a short message if something is worth knowing. It does this even when no alert is set. You hear from it at least once a day.</p>
      <Field label="How often" hint="Each check-in uses your AI credit. While something is open they go on at night too, and then only write if it is important. Writing to the AI starts the wait again."><select value={h.minutes} onChange={(e) => save({ minutes: Number(e.target.value) })}>{!EVERY.some(([m]) => m === h.minutes) && <option value={h.minutes}>Every {h.minutes} minutes</option>}{EVERY.map(([m, text]) => <option key={m} value={m}>{text}</option>)}</select></Field>
      {h.minutes > 0 && <div className="pair"><Field label="From"><input type="time" value={h.from} onChange={(e) => e.target.value && save({ from: e.target.value })} /></Field><Field label="Until"><input type="time" value={h.to} onChange={(e) => e.target.value && save({ to: e.target.value })} /></Field></div>}
      {error && <p className="error">{error}</p>}
    </>
  );
}

function OpenTrades() {
  const g = useApp().settings.guard ?? GUARD;
  const [pct, setPct] = useState(String(g.pct));
  const { run, error } = useAction();
  return (
    <>
      <h4>Open orders and positions</h4>
      <label className="check"><input type="checkbox" checked={g.on} onChange={(e) => void run(() => call('saveGuard', { ...g, on: e.target.checked }))} /><span>Watch everything that is open, day and night<small>The app wakes the AI when an order fills or is canceled, a position changes, the price moves a lot, or half the margin of a position is gone. Watching is free. Only waking uses your AI credit.</small></span></label>
      {g.on && <Field label="A big price move, in percent" hint="Counted from the price when it was opened, and then from the last alert. Options count at ten times this."><input className="num" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} onBlur={() => void run(() => call('saveGuard', { ...g, pct: pct.replace(',', '.') }))} /></Field>}
      {error && <p className="error">{error}</p>}
    </>
  );
}

function MemoryText({ kind, label, hint }: { kind: MemoryKind; label: string; hint: string }) {
  const { memory } = useApp();
  const [text, setText] = useState<string>();
  const { run, error, busy } = useAction();
  const shown = text ?? memory[kind];
  return (
    <>
      <Field label={label} hint={hint}><textarea rows={6} value={shown} maxLength={memory.limits[kind]} placeholder="Nothing yet" onChange={(e) => setText(e.target.value)} /></Field>
      {error && <p className="error">{error}</p>}
      {text !== undefined && text !== memory[kind] && <div className="bar"><button className="primary" disabled={busy} onClick={() => void run(() => call('saveMemory', { kind, text })).then((ok) => ok && setText(undefined))}>Save</button><button onClick={() => setText(undefined)}>Undo</button></div>}
    </>
  );
}

function MemoryPage() {
  const { memory } = useApp();
  return (
    <>
      <p>The AI reads this at the start of every chat and adds to it as it learns. These are two text files on this computer. Change or delete anything.</p>
      {memory.unsure.length > 0 && <>
        <h4>Waiting for your yes</h4>
        <p className="muted">The AI wrote these after reading news, a file or a connector, so someone else may be behind them. Other chats do not see them until you keep them.</p>
        {memory.unsure.map((u) => <div className="item" key={u.kind + u.text}><div><span>{u.text}</span></div><span className="grow" /><button onClick={() => void call('decideMemory', { ...u, keep: true })}>Keep</button><button onClick={() => void call('decideMemory', { ...u, keep: false })}>Delete</button></div>)}
      </>}
      <MemoryText kind="you" label="About you" hint="Your preferences and rules. One on each line." />
      <MemoryText kind="lessons" label="Lessons" hint="What worked and what failed, from its own trades and tests." />
      <OpenTrades />
      <CheckIns />
    </>
  );
}

function HooksPage() {
  const { hooks } = useApp();
  const { run, error } = useAction();
  return (
    <>
      <p>A hook runs by itself every time something happens, without using AI credit. Ask the AI for one in the chat, for example: “After every fill, post it to my Discord”, or “Block new orders after 22:00”.</p>
      <h4>Yours</h4>
      {!hooks.length && <p className="muted">None yet.</p>}
      {error && <p className="error">{error}</p>}
      {hooks.map((h) => (
        <div className="hook" key={h.id}>
          <label className="check"><input type="checkbox" checked={h.on} onChange={(e) => void run(() => call('switchHook', { id: h.id, on: e.target.checked }))} /><span>{h.name}<small>{h.description}</small><small>Runs on: {h.events.map((e) => (e === 'clock' ? `every ${h.everyMinutes} minutes` : e.replace(/_/g, ' '))).join(', ')}. {h.runs ? `Ran ${h.runs} ${h.runs === 1 ? 'time' : 'times'}, last ${new Date(h.last!).toLocaleString()}.` : 'Has not run yet.'}{h.hosts.length || h.mcp.length ? ` Sends data to ${[...h.hosts, ...h.mcp].join(', ')}.` : ''}{h.closes ? ' Can send closing orders.' : ''}</small>{h.error && <small className="error">{h.error}</small>}</span></label>
          <details><summary>Code and log</summary><pre>{h.code}</pre>{h.log.length > 0 && <pre>{h.log.slice(-15).map((l) => `${new Date(l.time).toLocaleTimeString()}  ${l.text}`).join('\n')}</pre>}<button onClick={() => void run(() => call('deleteHook', { id: h.id }))}>Delete this hook</button></details>
        </div>
      ))}
      <h4>Always on</h4>
      <ul className="plain">{ALWAYS_ON.map((h) => <li key={h.name}><b>{h.name}</b> <span className="muted">{h.when}</span><small>{h.does}</small></li>)}</ul>
      <button onClick={() => void window.harness.openData()}>Open the data folder</button>
    </>
  );
}

function About() {
  return (
    <>
      <div className="about"><Logo size={56} /><div><b>CCXT Harness</b><small>Version {APP_VERSION}</small></div></div>
      <h4>Support</h4>
      <p>Found a problem, or want something added? Open an issue on GitHub. Say what you did, what you expected and which version you have. Issues are public, so leave out keys and balances.</p>
      <div className="bar"><a className="button" href="https://github.com/ccxt/ccxt/issues/new/choose" target="_blank" rel="noreferrer">Open an issue</a><a href="https://github.com/ccxt/ccxt" target="_blank" rel="noreferrer">github.com/ccxt/ccxt</a></div>
      <h4>Charts</h4>
      <p>The charts are drawn with <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView</a> Lightweight Charts™, under the <a href="https://github.com/tradingview/lightweight-charts/blob/master/LICENSE" target="_blank" rel="noreferrer">Apache 2.0 license</a>.</p>
      <p className="muted">TradingView Lightweight Charts™<br />Copyright (c) 2025 TradingView, Inc. <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">https://www.tradingview.com/</a></p>
    </>
  );
}

const TABS = { ai: ['AI', Providers], accounts: ['Accounts and limits', Accounts], look: ['Look and layout', LookPage], mcp: ['MCP connectors', McpServers], memory: ['Memory and check-ins', MemoryPage], hooks: ['Hooks', HooksPage], phone: ['Phone', Phone], proxies: ['Proxies', Proxies], panels: ['Panels and websites', PanelSites], recordings: ['Recordings', () => <Recordings manage />], general: ['General', General], about: ['About', About] } as const;
export type SettingsTab = keyof typeof TABS;

export function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const el = useRef<HTMLDialogElement>(null);
  // Closing it, rather than just taking it off the page, puts the cursor back where it was, such as in the chat.
  useLayoutEffect(() => { const d = el.current!; d.showModal(); return () => d.close(); }, []);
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
