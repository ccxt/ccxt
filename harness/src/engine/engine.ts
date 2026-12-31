import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { PANEL_ACCESS, siteOf } from '../shared/access';
import type { AccountConfig, Approval, Desk, Limits, MemoryKind, Notice, OrderRecord, PanelSpec, ProviderConfig, ProxyConfig, Secrets, Settings, Snapshot, WidgetSpec } from '../shared/types';
import { Agent, explain } from './agent/agent';
import { ChatGPT, type Tokens } from './agent/chatgpt';
import { makeProvider, PRESETS } from './agent/providers';
import { buildTools, external, compareMarkets, scanArbitrage, searchPrediction } from './agent/tools';
import { tryExchange, Markets, parseTopic } from './markets';
import { GUARD, Guard, type GuardEvent } from './guard';
import { checkInText, eventText, HEARTBEAT, inHours, isDue } from './heartbeat';
import { hookId, Hooks } from './hooks';
import { Journal } from './journal';
import { Mcp } from './mcp';
import { Memory } from './memory';
import { News } from './news';
import { release, version } from '../shared/release';
import { MAX_FILE_BYTES, readFiles } from '../shared/files';
import type { ScreenView } from '../shared/screen';
import { readFeed, type FeedItem } from '../shared/feed';
import { cleanChartProps, cleanDrawing, describeDrawing, drawingLines, drawingName, indicatorName, type ChartProps, type ChartView, type Drawing, type Indicator } from '../shared/chart';
import { describeOrder, readIntent } from '../shared/order';
import { parseProxy, proxyUses } from '../shared/proxy';
import { lossText } from './lossstop';
import { Orders } from './orders';
import { accountProxy, ccxtRoute, checkProxy, proxyUrl, routeOther } from './proxy';
import { Recorder } from './recorder';
import { Store, uid } from './store';
import { Strategies } from './strategies';
import { Telegram } from './telegram';
import { Custom, type WorkspaceFile } from './custom';
import { describeShared, readShared, share, takeOver } from './share';
import type { LimitsAsk } from '../shared/custom';
import { Usage } from './usage';
import { Watches } from './watches';

const APPROVAL_MS = 10 * 60_000;

const LOOK_MS = 25_000;
export const PAPER_LIMITS: Limits = { mode: 'auto', maxOrderUsd: 5000, maxDailyUsd: 1_000_000, maxDailyLossUsd: 2000, maxOrdersPerMinute: 60, maxLeverage: 10, allowedSymbols: [] };
/** Real accounts start strict. The user loosens them on purpose. */
export const LIVE_LIMITS: Limits = { mode: 'ask', maxOrderUsd: 25, maxDailyUsd: 250, maxDailyLossUsd: 25, maxOrdersPerMinute: 10, maxLeverage: 3, allowedSymbols: [] };

export type Emit = (event: string, payload: unknown) => void;

/** Everything except windows and key storage. Runs in its own process, so a frozen interface cannot stop a strategy. */
export class Engine {
  readonly store: Store;
  readonly markets = new Markets(() => ccxtRoute(proxyUrl(this.settings, this.secrets, this.settings.exchangeProxy)));
  readonly orders: Orders;
  readonly strategies: Strategies;
  readonly recorder: Recorder;
  readonly watches: Watches;
  readonly news: News;
  readonly mcp: Mcp;
  readonly telegram: Telegram;
  readonly memory: Memory;
  readonly guard: Guard;
  readonly hooks: Hooks;
  readonly journal: Journal;
  readonly custom: Custom;
  /** Accounts whose past has been looked at since they were connected. */
  private journaled = new Set<string>();
  settings: Settings;
  private desks: Desk[];
  private agents = new Map<string, Agent>();
  private asks = new Map<string, { ask: LimitsAsk; before: string; done(answer: string): void }>();
  /** Where limits are kept. `vault`: encrypted with the keys. `file`: this computer has no key store. `locked`: it did not open this time. */
  private limitsIn: 'vault' | 'file' | 'locked';
  private limitsSaved?: string;
  private approvals = new Map<string, { approval: Approval; settle: (ok: boolean, how?: string) => void }>();
  private notices: Notice[];
  private equity: [number, number][];
  private wakes: number[] = [];
  private usage: Usage;
  private chatgpt: ChatGPT;
  private tools: ReturnType<typeof buildTools>;
  private feeds = new Map<string, { count: number; stop: () => void }>();
  private feedCache = new Map<string, { time: number; items: Promise<FeedItem[]> }>();
  private dirty = new Set<string>();
  private flusher = setInterval(() => this.flush(), 200);
  /** What the user sees on each chart window, and what they did there since the AI last looked. */
  private chartViews = new Map<string, ChartView>();
  /** Rows of windows that fit on the user's screen, as the window last said. */
  private rows?: number;
  private looks = new Map<string, (seen: ScreenView) => void>();
  private chartNews = new Map<string, string[]>();
  private followers = new Map<string, NodeJS.Timeout>();
  private equityTimer = setInterval(() => this.recordEquity(), 60_000);
  /** The clock is read each time, because a timer of hours stands still while the computer sleeps. */
  private heartbeatTimer = setInterval(() => process.uptime() > 120 && this.heartbeat(), 30_000);
  /** What happened to open orders and positions, waiting a moment so that things that belong together arrive together. */
  private events: (GuardEvent & { time: number; told?: boolean })[] = [];
  private eventTimer = setInterval(() => this.tellEvents(), 1000);
  /** Accounts with something open that do not answer, since when. */
  private silent = new Map<string, { since: number; told?: boolean }>();
  private startTimer: NodeJS.Timeout;
  private beat: { last: number; ping: number; equity?: number };

  constructor(dir: string, private secrets: Secrets, private playbookDir: string, private emit: Emit, options: { custom?: string; limits?: 'vault' | 'file' | 'locked' } = {}) {
    this.store = new Store(dir);
    this.limitsIn = options.limits ?? 'file';
    this.settings = this.openSettings(this.store.read<any>('settings.json', {
      accounts: [
        { id: 'paper_okx', name: 'Paper OKX', exchange: 'okx', env: 'paper', limits: PAPER_LIMITS, paperStart: { USDT: 10_000 } },
        { id: 'paper_kucoin', name: 'Paper KuCoin', exchange: 'kucoin', env: 'paper', limits: PAPER_LIMITS, paperStart: { USDT: 10_000 } },
      ],
      providers: [],
      mcp: [],
      maxWakesPerHour: 12,
    }));
    this.memory = new Memory(this.store, () => this.dirty.add('memory'));
    this.beat = this.store.read('heartbeat.json', { last: Date.now(), ping: Date.now() });
    this.store.write('heartbeat.json', this.beat);
    this.desks = this.store.read<Desk[]>('desks.json', []);
    for (const d of this.desks) if (d.name === 'New desk') d.name = 'New workspace'; // its name in earlier versions
    if (!this.desks.length) this.desks = [this.blankDesk('New workspace')];
    // Drawings saved by earlier versions were all made by the AI and had no id.
    for (const d of this.desks) for (const list of Object.values(d.drawings ?? {})) for (const x of list) Object.assign(x, { id: x.id ?? uid('draw'), by: x.by ?? 'ai' });
    this.notices = this.store.readLines<Notice>('notices.jsonl', 100);
    this.equity = this.store.readLines<[number, number]>('equity.jsonl', 5000);
    const oldPanels = this.store.list('panels').filter((f) => f.endsWith('.json')).flatMap((f) => this.store.read<PanelSpec | undefined>(`panels/${f}`, undefined) ?? []);
    const guide = fs.readFileSync(path.join(playbookDir, 'change-the-app.md'), 'utf8');
    this.custom = new Custom(options.custom ?? path.join(dir, 'custom'), {
      changed: () => {
        this.settings.look = this.custom.look;
        this.dirty.add('custom').add('settings').add('desks');
      },
      panels: (all) => this.emit('panels', all),
      workspace: (id, file) => this.workspaceFile(id, file),
      notice: (title, text) => this.notice('warn', title, text),
    }, guide, { read: () => this.store.read('workspace-files.json', {}), write: (v) => this.store.write('workspace-files.json', v) }, oldPanels);
    for (const p of oldPanels) this.store.rename(`panels/${p.id}.json`, `panels/${p.id}.json.moved`);
    // The look of earlier versions was one of the settings.
    if (this.settings.look) {
      const old = this.settings.look;
      try {
        this.custom.scan();
        this.custom.choose({ theme: this.custom.add('themes', old) });
      } catch (e: any) {
        this.notice('warn', 'Your theme could not be taken over', e.message);
      }
    }
    this.telegram = new Telegram({
      settings: () => this.settings.telegram,
      save: (next) => {
        this.settings.telegram = next;
        this.saveSettings();
      },
      token: () => this.secrets.telegram?.token,
      decide: (id, ok) => this.decide(id, ok, ok ? 'Approved by you on Telegram.' : 'Declined by you on Telegram.'),
      changed: () => this.dirty.add('telegram'),
    });
    this.hooks = new Hooks(this.store, {
      accounts: () => this.orders?.views() ?? [],
      orders: () => this.orders.records,
      strategies: () => [...this.strategies.views.values()],
      notice: (...a) => this.notice(...a),
      wake: (deskId, text, outside) => this.wake(this.desks.some((d) => d.id === deskId) ? deskId! : this.lastDesk().id, outside ? external('hook', text) : text, outside),
      submit: async (intent, hook) => {
        // What was just bought may not be in the balances yet.
        const account = [...this.orders.accounts.values()].find((x) => [x.config.id, x.config.name].includes(intent.account));
        if (account) await this.orders.refresh(account.config.id);
        const [r] = await this.orders.submit([intent], { kind: 'agent', label: `Hook: ${hook.name}`, deskId: hook.deskId, tainted: hook.outside, closingOnly: true });
        if (r.status === 'rejected') throw new Error(r.error ?? 'The exchange refused the order');
      },
      mcp: (server, tool, args) => this.mcp.call(server, tool, args),
      changed: () => this.dirty.add('hooks'),
    });
    this.guard = new Guard(this.store, {
      settings: () => this.settings.guard ?? GUARD,
      records: () => this.orders.records,
      listen: (exchange, symbol, cb) => this.markets.listen({ id: '', kind: 'ticker', exchange, symbol }, cb),
      status: (account, o) => this.orders.find(account).broker.status(o.exchangeId, o.symbol, o.kind),
      happened: (e) => this.happened(e),
      position: (...a) => {
        this.hooks.position(...a);
        this.journal.soon(a[0]);
      },
      filledElsewhere: (account, { protective, ...o }, now) => this.ordered('order_filled', { ...o, id: o.exchangeId, account, status: 'filled', filled: now.filled, average: now.average, feeUsd: now.feeUsd, valueUsd: 0, source: protective ? 'exit of another order' : 'outside this app' }),
    });
    this.journal = new Journal(this.store, this.markets, {
      account: (id) => this.orders.accounts.get(id),
      views: () => this.orders.views(),
      records: () => this.orders.records,
    });
    this.orders = new Orders(this.store, this.markets, {
      settings: () => this.settings,
      approve: (r) => this.approve(r),
      carriedOut: (text) => this.telegram.outcome(text),
      notice: (...a) => this.notice(...a),
      changed: (what) => this.dirty.add(what),
      before: (order) => this.hooks.before(order),
      order: (event, record) => this.ordered(event, record),
      booked: (account, e) => this.journal.booked(account, e),
      lossCount: (id, lossCount) => {
        const a = this.settings.accounts.find((x) => x.id === id);
        if (!a) return;
        a.limits = { ...a.limits, lossCount };
        this.saveSettings();
      },
      stopStrategies: (id, why) => this.strategies.stopUsing(id, why),
      guard: {
        flowed: (...a) => this.guard.flowed(...a),
        order: (...a) => this.guard.order(...a),
        canceling: (id) => this.guard.canceling(id),
        seen: (view, state) => {
          this.silent.delete(view.id);
          this.guard.seen(view, state);
          if (!this.journaled.has(view.id)) {
            this.journaled.add(view.id);
            void this.journal.connect(view.id).catch((e) => this.notice('warn', 'The journal could not read an account', `${view.name}: ${e.message}`));
          }
        },
        failed: (account, error) => this.unreachable(account, error),
      },
    });
    this.chatgpt = new ChatGPT({
      account: () => this.settings.chatgpt?.account,
      tokens: () => this.secrets.chatgpt as Tokens | undefined,
      host: () => {
        this.settings.chatgpt ??= { host: `urn:uuid:${crypto.randomUUID()}`, signedIn: false };
        this.saveSettings();
        return this.settings.chatgpt.host;
      },
      save: (account, tokens) => {
        this.settings.chatgpt = { ...this.settings.chatgpt!, account, signedIn: Boolean(tokens) };
        if (tokens) this.secrets.chatgpt = tokens;
        else delete this.secrets.chatgpt;
        this.emit('vault', { name: 'chatgpt', values: tokens });
        this.saveSettings();
      },
    });
    // Where the system could not keep the tokens, the sign-in is gone too.
    if (this.settings.chatgpt) this.settings.chatgpt.signedIn = Boolean(this.secrets.chatgpt);
    this.usage = new Usage(release.usage, version, () => this.settings.usage, (next) => {
      this.settings.usage = next;
      this.saveSettings();
    });
    for (const a of this.settings.accounts) this.connectAccount(a.id);
    this.recorder = new Recorder(this.store, this.markets, {
      changed: () => this.dirty.add('recordings'),
      notice: (...a) => this.notice(...a),
      limitBytes: () => (this.settings.recordingLimitGb ?? 5) * 1e9,
    });
    this.strategies = new Strategies(this.store, this.markets, this.orders, {
      notice: (...a) => this.notice(...a),
      wake: (deskId, text) => this.wake(deskId, text, false),
      changed: () => this.dirty.add('strategies'),
      metrics: (id, time, values) => this.emit('metric', { id, time, values }),
      halted: () => Boolean(this.settings.halted),
      resumes: () => Boolean(this.settings.resumeStrategies),
      stopped: (s) => this.hooks.emit('strategy_stopped', { strategy: { id: s.id, name: s.name, status: s.status, error: s.error } }),
      drawings: (deskId, exchange, symbol) => (this.desks.find((d) => d.id === deskId)?.drawings?.[`${exchange}|${symbol}`] ?? []).map((d) => ({ id: d.id, by: d.by, kind: d.kind, label: d.label, exchange, symbol, lines: Object.fromEntries(drawingLines(d, Date.now()).map((l) => [l.name, l.price])) })),
    }, this.recorder);
    routeOther(this.settings, this.secrets);
    this.mcp = new Mcp(() => this.dirty.add('mcp'), (id) => this.secrets[`mcp:${id}`] ?? {}, () => proxyUrl(this.settings, this.secrets, this.settings.otherProxy));
    const mcpReady = this.mcp.sync(this.settings.mcp);
    this.watches = new Watches(this.store, this.markets, {
      changed: () => this.dirty.add('watches'),
      drawing: (deskId, exchange, symbol, id) => this.desks.find((d) => d.id === deskId)?.drawings?.[`${exchange}|${symbol}`]?.find((d) => d.id === id),
      mcpEvents: async (c, cb) => {
        await mcpReady;
        return this.mcp.subscribe(c.server, c.event, c.arguments, cb);
      },
      fired: (watch, text, outside) => {
        this.hooks.emit('alert', { name: watch.name, text }, { outside });
        if (watch.action === 'notify') this.notice('warn', watch.name, text, watch.deskId);
        else this.wake(watch.deskId, `Watch "${watch.name}" fired. ${outside ? external('watch', text) : text}\nWhat you asked yourself to do: ${watch.prompt ?? 'Decide whether this matters to the user.'}`, outside);
      },
    });
    this.news = new News((fresh) => {
      this.dirty.add('news');
      this.watches.onNews(fresh);
    });
    this.tools = buildTools({
      markets: this.markets, orders: this.orders, strategies: this.strategies, recorder: this.recorder, watches: this.watches, news: this.news, mcp: this.mcp,
      approve: (r) => this.approve(r),
      notice: (...a) => this.notice(...a),
      feeds: {
        has: (name) => this.settings.feeds?.includes(name) ?? false,
        allow: (name) => {
          this.settings.feeds = [...(this.settings.feeds ?? []), name];
          this.saveSettings();
        },
      },
      halt: (reason, by) => this.halt(reason, by),
      layout: (deskId, widgets, mode) => this.layout(deskId, widgets, mode),
      look: (deskId, widget, signal) => this.look(deskId, widget, signal),
      widgets: (deskId) => this.desk(deskId).widgets,
      draw: (deskId, exchange, symbol, drawings, mode) => {
        const old = this.desk(deskId).drawings?.[`${exchange}|${symbol}`] ?? [];
        const made = drawings.map((d) => {
          const before = old.find((o) => o.id === d.id);
          if (d.id && !before) throw new Error(`There is no drawing "${d.id}" on this chart. Leave out the id to add a new one.`);
          return cleanDrawing(d, before?.id ?? uid('draw'), before?.by ?? 'ai');
        });
        // What the user drew stays, unless the AI changes that drawing by its id.
        const kept = old.filter((o) => (mode === 'add' || o.by === 'user') && !made.some((m) => m.id === o.id));
        this.setDrawings(deskId, exchange, symbol, [...kept, ...made]);
        return made.map((d) => ({ id: d.id, drawn: describeDrawing(d, Date.now()) }));
      },
      erase: (deskId, exchange, symbol, ids) => {
        const old = this.desk(deskId).drawings?.[`${exchange}|${symbol}`] ?? [];
        const missing = ids.filter((id) => !old.some((d) => d.id === id));
        if (missing.length) throw new Error(`Not on this chart: ${missing.join(', ')}`);
        this.setDrawings(deskId, exchange, symbol, old.filter((d) => !ids.includes(d.id)));
      },
      drawings: (deskId, exchange, symbol) => this.desk(deskId).drawings?.[`${exchange}|${symbol}`] ?? [],
      chart: (deskId, exchange, symbol, id) => {
        const charts = this.desk(deskId).widgets.filter((w) => w.kind === 'chart' && (id ? w.id === id : w.props.exchange === exchange && w.props.symbol === symbol));
        return charts[0] && { id: charts[0].id, props: charts[0].props as ChartProps, view: this.chartViews.get(charts[0].id) };
      },
      setChart: (deskId, id, patch) => {
        const w = this.desk(deskId).widgets.find((x) => x.id === id)!;
        w.props = { ...w.props, ...patch };
        this.dirty.add('desks');
      },
      savePanel: (panel) => this.savePanel(panel),
      panelSites: { access: () => this.settings.panelAccess ?? PANEL_ACCESS, allow: (sites) => this.allowSites(sites) },
      setLook: (look) => {
        const same = look && [...this.custom.themes].find(([, t]) => t.name === look.name)?.[0];
        this.custom.choose({ theme: look ? this.custom.add('themes', look, same) : this.custom.plain });
      },
      custom: this.custom,
      askLimits: (deskId, ask, signal) => this.askLimits(deskId, ask, signal),
      playbook: (name) => this.playbook(name),
      savePlaybook: (name, text) => {
        if (fs.existsSync(path.join(this.playbookDir, `${name}.md`))) throw new Error(`"${name}" is a built-in playbook. Choose another name.`);
        this.store.writeText(`playbooks/${name}.md`, text);
        this.dirty.add('playbooks');
      },
      remember: (kind, change, outside) => this.memory.change(kind, change, outside),
      searchChats: (query, limit) => this.searchChats(query, limit),
      hooks: this.hooks,
      journal: this.journal,
      hookId,
      addPaperAccount: (exchange, name, start) => {
        if (this.settings.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already an account called "${name}"`);
        const id = uid('paper');
        this.settings.accounts.push({ id, name, exchange, env: 'paper', limits: PAPER_LIMITS, paperStart: start });
        this.saveSettings();
        this.connectAccount(id);
        return id;
      },
    });
    this.custom.scan();
    this.settings.look = this.custom.look;
    if (this.limitsIn === 'locked' && this.limitsMoved) this.notice('warn', 'Your limits could not be opened', 'They are kept with your saved keys, and your computer did not open those. Until you restart the app and it can, every account has the limits it started with, and changes to them are not kept.');
    this.saveSettings();
    for (const d of this.desks) this.agent(d.id);
    this.telegram.start();
    void this.strategies.resume();
    this.startTimer = setTimeout(() => this.hooks.emit('app_started', {}), 20_000);
  }

  private blankDesk(name: string): Desk {
    return { id: uid('desk'), name, state: 'idle', widgets: [], chat: [], usage: { input: 0, output: 0, cached: 0 } };
  }

  private desk(id: string) {
    const d = this.desks.find((x) => x.id === id);
    if (!d) throw new Error('No such workspace');
    return d;
  }

  private agent(deskId: string) {
    let a = this.agents.get(deskId);
    if (!a) {
      a = new Agent(deskId, this.store, {
        provider: () => {
          const config = this.settings.providers.find((p) => p.id === this.settings.activeProvider);
          return config && { config, key: this.keyOf(config) };
        },
        memory: (outside) => this.memory.text(outside),
        state: (id, peek) => this.deskState(id, peek),
        tools: this.tools,
        chat: (id, item) => {
          const desk = this.desk(id);
          const at = desk.chat.findIndex((c) => c.id === item.id);
          if (at >= 0) desk.chat[at] = item;
          else desk.chat = [...desk.chat, item].slice(-400);
          if (item.role === 'user' || item.role === 'assistant') this.store.append(`chats/${id}.jsonl`, { time: item.time, role: item.role, text: item.text, outside: this.agents.get(id)?.outside || undefined });
          this.emit('chat', { deskId: id, item });
          this.dirty.add('desks');
        },
        stream: (id, msg, delta) => this.emit('delta', { deskId: id, id: msg, delta }),
        desk: (id) => this.desk(id),
        changed: () => this.dirty.add('desks'),
      });
      this.agents.set(deskId, a);
    }
    return a;
  }

  /** What the AI needs to know at the start of each turn, kept small because it is sent every time. */
  private deskState(deskId: string, peek = false) {
    const desk = this.desk(deskId);
    const news = this.chartNews.get(deskId);
    if (!peek) this.chartNews.delete(deskId);
    return {
      time: new Date().toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      halted: this.settings.halted?.reason,
      rowsOnScreen: this.rows,
      accounts: this.orders.views().map((a) => ({ name: a.name, exchange: a.exchange, env: a.env, equityUsd: Math.round(a.equityUsd * 100) / 100, mode: a.limits.mode, maxOrderUsd: a.limits.maxOrderUsd, stopped: a.limits.lossCount?.hit && lossText(a.limits.lossCount.hit), error: a.error })),
      open: this.openNow(),
      strategies: [...this.strategies.views.values()].filter((s) => s.deskId === deskId).map((s) => ({ id: s.id, name: s.name, status: s.status, metrics: s.metrics, error: s.error })),
      watches: this.watches.all.filter((w) => w.deskId === deskId).map((w) => ({ id: w.id, name: w.name, condition: w.condition, action: w.action, error: w.error })),
      hooks: [...this.hooks.views.values()].map((h) => ({ id: h.id, name: h.name, events: h.events, on: h.on, error: h.error })),
      recording: this.recorder.views().filter((r) => r.on).map((r) => `${r.symbol} on ${r.exchange}`),
      layout: desk.widgets.map((w) => ({ id: w.kind === 'chart' ? w.id : undefined, kind: w.kind, props: w.props, x: w.x, y: w.y, w: w.w, h: w.h, onScreen: this.seen(w.id) })),
      drawings: Object.fromEntries(Object.entries(desk.drawings ?? {}).map(([k, list]) => [k, list.map((d) => ({ ...d, pricesNow: ['trend', 'channel', 'fib'].includes(d.kind) ? drawingLines(d, Date.now()).map((l) => `${l.name} ${Number(l.price.toPrecision(7))}`).join(', ') : undefined }))])),
      userOnCharts: peek ? undefined : news,
      mcpServers: this.mcp.views().map((m) => ({ name: m.name, status: m.status, tools: m.tools, events: m.events })),
      playbooks: this.playbooks().map((p) => `${p.name}: ${p.summary}`),
    };
  }

  /** In front of the AI at every turn, so that nothing open is forgotten. */
  private openNow() {
    const n = (v?: number) => (v === undefined ? undefined : Number(v.toPrecision(7)));
    const lines = this.orders.views().flatMap((a) => [
      ...a.positions.map((p) => ({ account: a.name, position: p.symbol, amount: n(p.amount), entry: n(p.entry), mark: n(p.mark), profitUsd: n(p.unrealizedUsd), liquidation: n(p.liquidation) })),
      ...a.openOrders.map((o) => ({ account: a.name, order: o.id, symbol: o.symbol, side: o.side, amount: n(o.amount), price: o.price, waitsFor: o.stopLossPrice ?? o.takeProfitPrice ?? o.triggerPrice ?? o.level, filled: o.filled || undefined, by: o.source })),
    ]);
    return lines.length > 25 ? [...lines.slice(0, 25), `and ${lines.length - 25} more, see portfolio`] : lines;
  }

  private seen(widgetId: string) {
    const v = this.chartViews.get(widgetId);
    return v && { from: new Date(v.from).toISOString().slice(0, 16), to: new Date(v.to).toISOString().slice(0, 16), low: v.low, high: v.high, selected: v.selected };
  }

  private setDrawings(deskId: string, exchange: string, symbol: string, list: Drawing[]) {
    const desk = this.desk(deskId);
    const key = `${exchange}|${symbol}`;
    // Past the limit the AI's oldest drawings go first.
    while (list.length > 60) list = list.filter((d) => d !== (list.find((x) => x.by === 'ai') ?? list[0]));
    const gone = (desk.drawings?.[key] ?? []).filter((o) => !list.some((d) => d.id === o.id)).map((o) => o.id);
    const { [key]: _, ...rest } = desk.drawings ?? {};
    desk.drawings = list.length ? { ...rest, [key]: list } : rest;
    this.watches.forget(deskId, gone);
    this.dirty.add('desks');
  }

  /** Kept for the AI's next turn. If a chart has "AI follows" on, the turn comes by itself once the user pauses. */
  private userDid(deskId: string, exchange: string, symbol: string, text: string, drew: boolean) {
    const line = `${new Date().toISOString().slice(11, 19)} ${symbol} on ${exchange}: ${text}`;
    this.chartNews.set(deskId, [...(this.chartNews.get(deskId) ?? []), line].slice(-12));
    if (!drew || !this.desk(deskId).widgets.some((w) => w.kind === 'chart' && w.props.follow && w.props.exchange === exchange && w.props.symbol === symbol)) return;
    clearTimeout(this.followers.get(deskId));
    this.followers.set(deskId, setTimeout(() => {
      this.followers.delete(deskId);
      const did = this.chartNews.get(deskId);
      if (!did || !this.desks.some((d) => d.id === deskId)) return;
      this.wake(deskId, `The user changed the chart, and asked you to follow it:\n${did.join('\n')}\nRead what it means for the plan. Act if it fits what they asked you to do, and answer in one or two sentences.`, false);
    }, 5000));
  }

  private playbooks() {
    const read = (dir: string, own: boolean) =>
      fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => ({ name: f.slice(0, -3), summary: fs.readFileSync(path.join(dir, f), 'utf8').split('\n')[0].replace(/^#+\s*/, '').slice(0, 140), own })) : [];
    return [...read(this.playbookDir, false), ...read(this.store.file('playbooks'), true)];
  }

  private playbook(name: string) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Playbook names use lowercase letters, digits and dashes');
    const builtIn = path.join(this.playbookDir, `${name}.md`);
    const text = fs.existsSync(builtIn) ? fs.readFileSync(builtIn, 'utf8') : this.store.readText(`playbooks/${name}.md`);
    if (!text) throw new Error(`No playbook "${name}". There are: ${this.playbooks().map((p) => p.name).join(', ')}`);
    return text;
  }

  private ordered(event: Parameters<Hooks['order']>[0], record: OrderRecord) {
    this.hooks.order(event, record);
    void this.journal.order(record).catch(() => {});
  }

  private connectAccount(id: string) {
    const config = this.settings.accounts.find((a) => a.id === id)!;
    this.journaled.delete(id);
    try {
      this.orders.setAccount(config, this.secrets[`account:${id}`], this.routeOf(config));
    } catch (e: any) {
      this.notice('warn', `Could not open ${config.name}`, e.message);
    }
  }

  private routeOf(config: AccountConfig) {
    return ccxtRoute(proxyUrl(this.settings, this.secrets, accountProxy(this.settings, config)));
  }

  /** After any change to the proxies. Orders and streams that are under way end on the old connection. */
  private async applyProxies() {
    if (routeOther(this.settings, this.secrets)) await this.mcp.restartPrograms(this.settings.mcp);
    await this.markets.reroute();
    await Promise.allSettled(this.settings.accounts.map(async (a) => {
      await this.orders.reroute(a.id, this.routeOf(a));
      await this.orders.refresh(a.id);
    }));
  }

  private knownProxy(id: unknown) {
    if (id && !this.settings.proxies?.some((p) => p.id === id)) throw new Error('This proxy does not exist');
    return (id as string) || undefined;
  }

  private keyOf(config: ProviderConfig) {
    return config.kind === 'chatgpt' ? () => this.chatgpt.token() : (this.secrets[`provider:${config.id}`]?.apiKey ?? '');
  }

  private saveSettings() {
    const { look, accounts, ...rest } = this.settings;
    const inFile = this.limitsIn === 'file' || !this.limitsMoved;
    this.store.write('settings.json', { ...rest, accounts: inFile ? accounts : accounts.map(({ limits, ...a }) => a), limitsMoved: this.limitsMoved || undefined });
    this.saveLimits();
    this.dirty.add('settings');
  }

  private limitsMoved = false;

  /**
   * Limits are kept with the keys, out of the files that a person or an agent edits. An account whose limits are not
   * there gets the ones it started with, which for real money are the strict ones.
   */
  private openSettings({ limitsMoved, ...raw }: any): Settings {
    const { limits: kept } = this.secrets;
    delete this.secrets.limits;
    this.limitsMoved = Boolean(limitsMoved || kept);
    if (!this.limitsMoved && this.limitsIn === 'vault') this.limitsMoved = true;
    else if (this.limitsMoved && this.limitsIn === 'file') this.limitsIn = 'locked';
    this.limitsSaved = kept && JSON.stringify(kept);
    const old = !limitsMoved && !kept;
    for (const a of raw.accounts as AccountConfig[]) {
      const first = a.env === 'paper' ? PAPER_LIMITS : LIVE_LIMITS;
      try {
        a.limits = checkedLimits({ ...first, ...(kept?.[a.id] ? JSON.parse(kept[a.id]) : old ? a.limits : {}) });
      } catch {
        a.limits = first;
      }
    }
    return raw;
  }

  private saveLimits() {
    if (this.limitsIn !== 'vault') return;
    const own = this.settings.accounts.filter((a) => JSON.stringify(a.limits) !== JSON.stringify(checkedLimits(a.env === 'paper' ? PAPER_LIMITS : LIVE_LIMITS)));
    // Nothing is written while every account has its first limits, because on a Mac that could ask for the password.
    if (!own.length && !this.limitsSaved) return;
    const values = Object.fromEntries(own.map((a) => [a.id, JSON.stringify(a.limits)]));
    const text = JSON.stringify(values);
    if (text === this.limitsSaved) return;
    this.limitsSaved = text;
    this.emit('vault', { name: 'limits', values });
  }

  /** Opens the limits of an account on the screen, and waits until the user is done with them. */
  private askLimits(deskId: string, { account, ...rest }: Omit<LimitsAsk, 'id' | 'deskId'>, signal: AbortSignal): Promise<string> {
    const { config } = this.orders.find(account);
    if (this.asks.size) throw new Error('The user already has a limits window open. Wait for them.');
    const ask: LimitsAsk = { ...rest, id: uid('limits'), deskId, account: config.id };
    const answer = new Promise<string>((resolve) => {
      const done = (text: string) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        this.asks.delete(ask.id);
        this.dirty.add('limitsAsk');
        resolve(text);
      };
      const stop = () => done('Stopped.');
      const timer = setTimeout(() => done('The user did not answer within 10 minutes. Nothing changed.'), APPROVAL_MS);
      signal.addEventListener('abort', stop);
      this.asks.set(ask.id, { ask, before: JSON.stringify(config.limits), done });
    });
    this.dirty.add('limitsAsk');
    this.emit('attention', { title: `The AI asks you to look at the limits of ${config.name}` });
    return this.agent(deskId).block(answer);
  }

  /** Someone changed a workspace file. What the user set on a chart that stays is kept. */
  private workspaceFile(id: string | undefined, file: WorkspaceFile): string {
    let desk = this.desks.find((d) => d.id === id);
    if (!desk) {
      desk = this.blankDesk(file.name);
      // The empty workspace of a first start makes room.
      if (this.desks.length === 1 && this.desks[0].name === 'New workspace' && !this.desks[0].widgets.length && !this.desks[0].chat.length) {
        this.agents.delete(this.desks[0].id);
        this.desks = [];
      }
      this.desks.push(desk);
      this.emit('chatReset', { deskId: desk.id });
    }
    const free = [...desk.widgets];
    const taken = new Set(this.desks.filter((d) => d !== desk).flatMap((d) => d.widgets.map((w) => w.id)));
    desk.name = file.name;
    desk.widgets = file.widgets.map(({ id: given, ...w }) => {
      const at = free.findIndex((o) => (given ? o.id === given : o.kind === w.kind && o.props.symbol === w.props.symbol && o.props.exchange === w.props.exchange));
      const old = at < 0 ? undefined : free.splice(at, 1)[0];
      const { exchange, symbol } = w.props;
      const id = old?.id ?? (given && /^\w+$/.test(given) && !taken.has(given) ? given : uid('w'));
      taken.add(id);
      return { ...w, id, props: w.kind === 'chart' ? { exchange, symbol, ...cleanChartProps(w.props) } : w.props };
    });
    this.dirty.add('desks');
    return desk.id;
  }

  private layout(deskId: string, widgets: Omit<WidgetSpec, 'id'>[], mode: 'replace' | 'add') {
    const desk = this.desk(deskId);
    const free = mode === 'replace' ? desk.widgets.filter((w) => w.kind === 'chart') : [];
    const made = widgets.map((w) => {
      // A chart that stays keeps what the user set on it.
      const at = w.kind === 'chart' ? free.findIndex((o) => o.props.exchange === w.props?.exchange && o.props.symbol === w.props?.symbol) : -1;
      const old = at < 0 ? undefined : free.splice(at, 1)[0];
      const { exchange, symbol } = w.props ?? {};
      return { ...w, props: w.kind === 'chart' ? { ...old?.props, exchange, symbol, ...cleanChartProps(w.props) } : (w.props ?? {}), id: old?.id ?? uid('w') };
    });
    if (mode === 'add') {
      const bottom = Math.max(0, ...desk.widgets.map((w) => w.y + w.h));
      const hits = (a: any, b: any) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      if (made.some((m) => desk.widgets.some((d) => hits(m, d)))) made.forEach((m) => (m.y += bottom));
      desk.widgets = [...desk.widgets, ...made];
    } else desk.widgets = made;
    this.dirty.add('desks');
    const used = Math.max(0, ...desk.widgets.map((w) => w.y + w.h));
    const { rows } = this;
    return {
      windows: made.map((w) => ({ id: w.id, kind: w.kind })),
      fit: rows === undefined ? undefined
        : used > rows ? `The windows take ${used} rows and ${rows} fit on the user's screen, so what is below row ${rows} needs scrolling.`
          : used < rows ? `The windows take ${used} rows and ${rows} fit on the user's screen, so the lowest ${rows - used} are empty. Make some windows higher if the user wants a full screen.`
            : `The windows fill the ${rows} rows of the user's screen.`,
    };
  }

  /** The app window looks at itself, because only it knows what is really on the screen. */
  private look(deskId: string, widget: string | undefined, signal: AbortSignal): Promise<ScreenView> {
    const id = uid('look');
    return new Promise((resolve) => {
      const done = (seen: ScreenView) => {
        clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        this.looks.delete(id);
        resolve(seen);
      };
      const stop = () => done({ hidden: 'Stopped.' });
      const timer = setTimeout(() => done({ hidden: 'The app window did not answer, so the screen could not be looked at. Say that you did not check how it looks.' }), LOOK_MS);
      signal.addEventListener('abort', stop);
      this.looks.set(id, done);
      this.flush();
      this.emit('look', { id, deskId, widget });
    });
  }

  private allowSites(sites: string[]) {
    const now = this.settings.panelAccess ?? PANEL_ACCESS;
    this.settings.panelAccess = { ...now, sites: [...new Set([...now.sites, ...sites.map(siteOf)])].sort() };
    this.saveSettings();
  }

  private savePanel(panel: { id?: string; title: string; html?: string; sites?: string[] }) {
    const { id, version } = this.custom.savePanel(panel);
    return { id, version };
  }

  private notice(level: Notice['level'], title: string, text: string, deskId?: string) {
    const n: Notice = { id: uid('note'), time: Date.now(), level, title, text, deskId };
    this.notices = [...this.notices, n].slice(-100);
    this.store.append('notices.jsonl', n);
    this.emit('notice', n);
    this.telegram.notice(n);
  }

  /** An unattended AI turn. Rate-limited because each one costs the user money. */
  private wake(deskId: string, text: string, outside: boolean) {
    if (!this.desks.some((d) => d.id === deskId)) return;
    this.trimWakes();
    if (this.wakes.length >= this.settings.maxWakesPerHour) {
      this.notice('warn', 'The AI was not woken', `It already woke ${this.wakes.length} times in the last hour, which is your limit. The event was: ${text.slice(0, 200)}`, deskId);
      return;
    }
    this.wakes.push(Date.now());
    const agent = this.agent(deskId);
    agent.say('event', text.replace(/<[^>]+>/g, '').trim().slice(0, 600));
    agent.send({ text, attended: false, external: outside });
  }

  private trimWakes() {
    this.wakes = this.wakes.filter((t) => t > Date.now() - 3_600_000);
  }

  /** Once every few hours the AI looks in by itself, on the desk the user last wrote on, for all desks together. */
  private heartbeat(now = Date.now()) {
    const desk = this.lastDesk();
    const h = this.settings.heartbeat ?? HEARTBEAT;
    if (!desk || !lastWrote(desk) || !this.settings.activeProvider || !isDue(h, Math.max(this.beat.last, lastWrote(desk)), now, this.guard.anythingOpen)) return;
    this.trimWakes();
    const agent = this.agent(desk.id);
    if (agent.busy || this.wakes.length >= this.settings.maxWakesPerHour) return;
    this.wakes.push(now);
    const views = this.orders.views();
    const equity = views.length && !views.some((v) => v.error || !v.dayStartUsd) ? Math.round(views.reduce((s, v) => s + v.equityUsd, 0) * 100) / 100 : undefined;
    const since = this.beat.last;
    const orders = this.orders.records.filter((o) => Math.max(o.time, o.filledAt ?? 0) > since);
    const all = [...this.strategies.views.values()];
    const facts = [
      `Time since then: ${Math.round((now - since) / 60_000)} minutes`,
      `Value of all accounts: ${equity === undefined ? 'not all accounts answered' : `$${equity}${this.beat.equity === undefined ? '' : `, it was $${this.beat.equity}`}`}`,
      `Orders placed or filled: ${orders.length ? orders.slice(-15).map((o) => `${o.side} ${o.amount} ${o.symbol} (${o.status}, by ${o.source})`).join('; ') : 'none'}`,
      `Strategies in all workspaces: ${all.length ? all.slice(0, 20).map((s) => `${s.name}: ${s.status}${s.error ? `, ${s.error.slice(0, 120)}` : ''}`).join('; ') : 'none'}`,
      `Watches in all workspaces: ${this.watches.all.length || 'none'}`,
      `Waiting for the user's yes: ${this.approvals.size || 'nothing'}`,
    ];
    const text = checkInText(facts, this.beat.ping, now, !inHours(h, new Date(now)));
    this.beat = { ...this.beat, last: now, equity: equity ?? this.beat.equity };
    this.store.write('heartbeat.json', this.beat);
    agent.say('event', `Check-in, every ${h.minutes < 120 ? `${h.minutes} minutes` : `${Number((h.minutes / 60).toFixed(1))} hours`}. You can change this in Settings, Memory and check-ins.`);
    agent.send({
      text, attended: false, external: false,
      checkIn: (said) => {
        this.beat.ping = Date.now();
        this.store.write('heartbeat.json', this.beat);
        this.notice('info', `Check-in: ${desk.name}`, said.length > 600 ? `${said.slice(0, 599)}…` : said, desk.id);
      },
    });
  }

  private happened(e: GuardEvent) {
    if (/ moved [+-]/.test(e.text)) this.hooks.emit('big_move', { account: this.accountName(e.account), symbol: e.symbol, text: e.text });
    this.events.push({ ...e, time: Date.now() });
    if (e.urgent) this.notice('critical', `${e.symbol} on ${this.accountName(e.account)}`, e.text, this.deskFor(e));
  }

  private accountName(id: string) {
    return this.settings.accounts.find((a) => a.id === id)?.name ?? id;
  }

  /** The desk that last traded it. Otherwise the one the user wrote on last. */
  private deskFor(e: { account: string; symbol: string }) {
    const from = this.orders.records.findLast((r) => r.account === e.account && r.symbol === e.symbol && r.deskId && this.desks.some((d) => d.id === r.deskId))?.deskId;
    return from ?? this.lastDesk().id;
  }

  /** Never dropped: what the AI cannot be told now stays until it can, and the user hears it from the app after a minute. */
  private tellEvents(now = Date.now()) {
    if (!this.events.length) return;
    this.trimWakes();
    for (const deskId of new Set(this.events.map((e) => this.deskFor(e)))) {
      const mine = this.events.filter((e) => this.deskFor(e) === deskId);
      if (now - Math.max(...mine.map((e) => e.time)) < 3000 && now - mine[0].time < 10_000) continue;
      const never = !this.settings.activeProvider || !this.settings.maxWakesPerHour;
      const agent = this.agent(deskId);
      if (never || agent.busy || this.wakes.length >= this.settings.maxWakesPerHour) {
        for (const e of mine) if (!e.told && (never || now - e.time > 60_000)) {
          e.told = true;
          if (!e.urgent) this.notice('warn', `${e.symbol} on ${this.accountName(e.account)}`, e.text, deskId);
        }
        // The AI reads the account as it is when it gets there, so old news is of no use to it.
        this.events = this.events.filter((e) => !mine.includes(e) || (!never && now - e.time < 3_600_000));
        continue;
      }
      this.events = this.events.filter((e) => !mine.includes(e));
      this.wakes.push(now);
      const running = [...this.strategies.views.values()].filter((s) => s.status === 'running');
      const facts = mine.slice(-20).map((e) => {
        const by = running.find((s) => s.accounts.includes(e.account) && s.inputs.some((i) => i.symbol === e.symbol));
        return `${this.accountName(e.account)}, ${new Date(e.time).toISOString().slice(11, 19)}: ${e.text}${by ? ` The strategy "${by.name}" trades this market and is running.` : ''}`;
      });
      agent.say('event', mine.slice(-20).map((e) => e.text).join('\n'));
      const title = [...new Set(mine.map((e) => e.symbol))].slice(0, 3).join(', ');
      agent.send({
        text: eventText(facts), attended: false, external: false, keep: true,
        checkIn: (said) => this.notice('warn', title, said.length > 600 ? `${said.slice(0, 599)}…` : said, deskId),
        failed: (why) => this.notice('warn', title, `${mine.map((e) => e.text).join(' ').slice(0, 500)} The AI could not look at it: ${why.slice(0, 200)}`, deskId),
      });
    }
  }

  private unreachable(account: AccountConfig, error: string, now = Date.now()) {
    if (!(this.settings.guard ?? GUARD).on || !this.guard.watches(account.id)) return;
    const s = this.silent.get(account.id) ?? { since: now };
    this.silent.set(account.id, s);
    if (s.told || now - s.since < 10 * 60_000) return;
    s.told = true;
    this.notice('critical', `${account.name} cannot be read`, `You have something open there, and the exchange has not answered this app for 10 minutes, so nobody is watching it. Look at the exchange itself. (${error})`);
  }

  private lastDesk() {
    return this.desks.reduce((a, b) => (lastWrote(b) > lastWrote(a) ? b : a), this.desks[0]);
  }

  private searchChats(query: string, limit: number) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = this.desks.flatMap((d) => this.store.readLines<{ time: number; role: string; text: string; outside?: boolean }>(`chats/${d.id}.jsonl`)
      .filter((l) => words.every((w) => l.text.toLowerCase().includes(w))).map((l) => ({ ...l, desk: d.name })))
      .sort((a, b) => b.time - a.time).slice(0, limit);
    return {
      outside: found.some((l) => l.outside),
      text: found.length ? found.map((l) => ({ time: new Date(l.time).toISOString().slice(0, 16), workspace: l.desk, who: l.role === 'user' ? 'user' : 'you', text: l.text.slice(0, 1200) })) : 'Nothing found. Try fewer or other words.',
    };
  }

  private approve(request: Omit<Approval, 'id' | 'expires'>): Promise<boolean> {
    const approval: Approval = { ...request, id: uid('ask'), expires: Date.now() + APPROVAL_MS };
    const answer = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => settle(false, 'Nobody answered in time, so it was declined.'), APPROVAL_MS);
      const settle = (ok: boolean, how = ok ? 'Approved in the app.' : 'No longer open. Nothing was done.') => {
        clearTimeout(timer);
        this.approvals.delete(approval.id);
        this.telegram.settled(approval.id, how);
        this.store.append('journal.jsonl', { event: 'approval', time: Date.now(), ok, approval });
        this.dirty.add('approvals');
        resolve(ok);
      };
      this.approvals.set(approval.id, { approval, settle });
    });
    this.dirty.add('approvals');
    this.emit('attention', approval);
    this.telegram.ask(approval);
    return approval.deskId && this.agents.has(approval.deskId) ? this.agent(approval.deskId).block(answer) : answer;
  }

  /** Timers stand still while a computer sleeps, so the clock is checked too: a late yes must not trade. */
  private decide(id: string, ok: boolean, how: string) {
    const open = this.approvals.get(id);
    if (!open) return false;
    if (Date.now() > open.approval.expires) {
      open.settle(false, 'Nobody answered in time, so it was declined.');
      return false;
    }
    open.settle(ok, how);
    return true;
  }

  private async halt(reason: string, by: string) {
    this.settings.halted = { time: Date.now(), reason, by };
    this.saveSettings();
    for (const a of [...this.approvals.values()]) a.settle(false);
    this.strategies.stopAll(`Trading was halted: ${reason}`);
    const { canceled, kept, failed } = await this.orders.cancelAll();
    const text = `${canceled} open orders canceled. ${kept ? `${kept} stop or target ${kept === 1 ? 'order was' : 'orders were'} kept, because they protect open positions. ` : ''}Positions were left as they are.${failed.length ? ` Could not cancel: ${failed.join('; ')}` : ''}`;
    this.notice('critical', `Trading halted by ${by === 'user' ? 'you' : 'the AI'}`, `${reason}. ${text}`);
    return text;
  }

  private recordEquity() {
    const views = this.orders.views();
    if (!views.length || views.some((v) => v.error || !v.dayStartUsd)) return; // a missing account would look like a loss
    const row: [number, number] = [Date.now(), Math.round(views.reduce((s, v) => s + v.equityUsd, 0) * 100) / 100];
    this.equity = [...this.equity, row].slice(-5000);
    this.store.append('equity.jsonl', row);
    this.emit('equity', row);
  }

  private deskViews(): Desk[] {
    for (const d of this.desks) {
      const a = this.agents.get(d.id);
      const watching = this.watches.all.some((w) => w.deskId === d.id) || [...this.strategies.views.values()].some((s) => s.deskId === d.id && s.status === 'running');
      d.state = a?.waiting || [...this.approvals.values()].some((x) => x.approval.deskId === d.id) ? 'blocked' : a?.busy ? 'working' : watching ? 'watching' : 'idle';
    }
    return this.desks;
  }

  private flush() {
    if (!this.dirty.size) return;
    const what = [...this.dirty];
    this.dirty.clear();
    if (what.some((w) => ['strategies', 'watches', 'approvals'].includes(w)) && !what.includes('desks')) what.push('desks');
    for (const w of what) {
      if (w === 'desks') {
        this.store.write('desks.json', this.desks);
        this.custom.sync(this.desks);
        this.emit('desks', this.deskViews().map(({ chat, ...d }) => d));
      } else this.emit(w, this.part(w));
    }
  }

  private part(name: string): unknown {
    switch (name) {
      case 'accounts': return this.orders.views();
      case 'orders': return this.orders.records.slice(-200) satisfies OrderRecord[];
      case 'strategies': return [...this.strategies.views.values()];
      case 'watches': return this.watches.all;
      case 'news': return this.news.items.slice(0, 100);
      case 'mcp': return this.mcp.views();
      case 'telegram': return this.telegram.view;
      case 'settings': return this.settings;
      case 'approvals': return [...this.approvals.values()].map((a) => a.approval);
      case 'playbooks': return this.playbooks();
      case 'recordings': return this.recordings();
      case 'memory': return this.memory.view();
      case 'hooks': return [...this.hooks.views.values()];
      case 'custom': return this.custom.view();
      case 'limitsAsk': return this.limitsAsk() ?? null;
    }
  }

  private limitsAsk() {
    return [...this.asks.values()][0]?.ask;
  }

  private recordings() {
    return { markets: this.recorder.views(), usedBytes: this.recorder.used() };
  }

  snapshot(): Snapshot {
    return {
      settings: this.settings, desks: this.deskViews(), accounts: this.orders.views(), strategies: [...this.strategies.views.values()], watches: this.watches.all,
      approvals: [...this.approvals.values()].map((a) => a.approval), notices: this.notices, orders: this.orders.records.slice(-200), news: this.news.items.slice(0, 100),
      mcp: this.mcp.views(), telegram: this.telegram.view, panels: [...this.custom.panels.values()], custom: this.custom.view(), limitsAsk: this.limitsAsk() ?? null, playbooks: this.playbooks(), memory: this.memory.view(), hooks: [...this.hooks.views.values()], equity: this.equity, recordings: this.recordings(), countsUsage: this.usage.available,
    };
  }

  /** Calls the interface can make. These carry the user's authority, so nothing here is reachable from a tool or a panel. */
  readonly rpc: Record<string, (args: any) => unknown> = {
    snapshot: () => this.snapshot(),
    presets: () => PRESETS,
    exchanges: () => Markets.ids(),
    credentials: ({ exchange }) => Markets.credentials(exchange),

    subscribe: ({ topic }) => {
      const feed = this.feeds.get(topic);
      if (feed) {
        feed.count++;
        const spec = parseTopic(topic);
        void this.markets.read(spec).then((value) => this.emit('data', { topic, value }), () => {});
        return;
      }
      let timer: NodeJS.Timeout | undefined;
      let latest: unknown;
      // The screen cannot show more than a few updates a second, so send only the newest.
      const stopListening = this.markets.listen(parseTopic(topic), (value) => {
        latest = value;
        timer ??= setTimeout(() => {
          timer = undefined;
          this.emit('data', { topic, value: latest });
        }, 250);
      });
      this.feeds.set(topic, { count: 1, stop: () => { clearTimeout(timer); stopListening(); } });
    },
    unsubscribe: ({ topic }) => {
      const feed = this.feeds.get(topic);
      if (feed && --feed.count <= 0) {
        feed.stop();
        this.feeds.delete(topic);
      }
    },
    compare: (args) => compareMarkets(this.markets, args.markets, args.timeframe),
    arbitrage: ({ symbols, exchanges, sizeUsd }) => Promise.all(symbols.slice(0, 12).map((s: string) => scanArbitrage(this.markets, s, exchanges.slice(0, 12), sizeUsd))),
    funding: ({ exchanges, symbols }) => Promise.all(exchanges.flatMap((exchange: string) => symbols.map(async (symbol: string) => {
      try {
        return { exchange, symbol, ...(await this.markets.fundingRate(exchange, symbol)) };
      } catch (e: any) {
        return { exchange, symbol, error: String(e.message).slice(0, 80) };
      }
    }))),
    /** Windows showing the same feed share one call, at most one a minute. */
    feed: async ({ server, tool, arguments: args = {} }) => {
      const key = JSON.stringify([server, tool, args]);
      const old = this.feedCache.get(key);
      if (old && Date.now() - old.time < 55_000) return { time: old.time, items: await old.items };
      if (this.mcp.tool(server, tool).annotations?.readOnlyHint !== true && !this.settings.feeds?.includes(`${server}/${tool}`)) throw new Error(`${tool} was not approved for a window. Ask the AI to add it again.`);
      const entry = { time: Date.now(), items: this.mcp.call(server, tool, args).then(readFeed) };
      if (this.feedCache.size > 30) this.feedCache.clear();
      this.feedCache.set(key, entry);
      entry.items.catch(() => this.feedCache.delete(key));
      return { time: entry.time, items: await entry.items };
    },
    journal: ({ days, scope }) => this.journal.view({ days: Math.min(3650, Math.max(1, Number(days) || 30)), scope }),
    journalRead: async ({ id, days }) => {
      await this.journal.sync(id, days && Math.min(730, Number(days)));
    },
    strategyStress: ({ id, days }) => this.strategies.stress(id, { days }),
    metricHistory: ({ id }) => this.strategies.history.get(id) ?? [],
    marketSearch: async ({ exchange, query }) => {
      if (Markets.isPrediction(exchange)) return (await searchPrediction(exchange, query)).flatMap((e) => e.markets.flatMap((m: any) => m.outcomes.map((o: any) => ({ symbol: o.outcome, title: `${m.title}: ${o.label}` }))));
      const ex = await this.markets.exchange(exchange);
      const q = String(query).toUpperCase();
      return Object.values<any>(ex.markets).filter((m) => m.active !== false && m.symbol.includes(q)).sort((a, b) => a.symbol.length - b.symbol.length).slice(0, 30).map((m) => ({ symbol: m.symbol, title: m.type }));
    },

    chat: ({ deskId, text, files: raw }) => {
      const desk = this.desk(deskId);
      const clean = String(text).trim().slice(0, 50_000);
      const files = readFiles(raw);
      if (!clean && !files.length) return;
      const agent = this.agent(deskId);
      agent.say('user', clean, undefined, files.length ? files.map((f) => f.name) : undefined);
      const title = clean || files[0].name;
      if (desk.name === 'New workspace') desk.name = title.replace(/\s+/g, ' ').slice(0, 38) + (title.length > 38 ? '…' : '');
      // Someone else may have written the file, so it counts as outside text, like a web page.
      agent.send({ text: clean || 'I attached this. What does it mean for my trading?', attended: true, external: files.length > 0, files });
      this.dirty.add('desks');
    },
    stopAgent: ({ deskId }) => {
      for (const a of [...this.asks.values()]) if (a.ask.deskId === deskId) a.done('The user stopped you.');
      for (const a of [...this.approvals.values()]) if (a.approval.deskId === deskId) a.settle(false);
      this.agent(deskId).stop();
    },
    addDesk: () => {
      const d = this.blankDesk('New workspace');
      this.desks.push(d);
      this.agent(d.id);
      this.dirty.add('desks');
      this.emit('chatReset', { deskId: d.id });
      return d.id;
    },
    renameDesk: ({ deskId, name }) => {
      this.desk(deskId).name = String(name).trim().slice(0, 60) || 'Workspace';
      this.dirty.add('desks');
    },
    removeDesk: async ({ deskId }) => {
      this.agent(deskId).stop();
      this.agents.delete(deskId);
      for (const s of [...this.strategies.views.values()].filter((x) => x.deskId === deskId)) await this.strategies.remove(s.id);
      for (const w of this.watches.all.filter((x) => x.deskId === deskId)) this.watches.remove(w.id);
      this.desks = this.desks.filter((d) => d.id !== deskId);
      this.custom.closed(deskId);
      this.store.remove(`chats/${deskId}.json`);
      this.store.remove(`chats/${deskId}.jsonl`);
      if (!this.desks.length) this.rpc.addDesk({});
      this.dirty.add('desks');
    },
    moveWidgets: ({ deskId, widgets }) => {
      const desk = this.desk(deskId);
      const at = new Map<string, any>(widgets.map((w: any) => [w.id, w]));
      desk.widgets = desk.widgets.map((w) => ({ ...w, ...(({ x, y, w: width, h }) => ({ x, y, w: width, h }))(at.get(w.id) ?? w) }));
      this.dirty.add('desks');
    },
    removeWidget: ({ deskId, id }) => {
      const desk = this.desk(deskId);
      desk.widgets = desk.widgets.filter((w) => w.id !== id);
      this.chartViews.delete(id);
      this.dirty.add('desks');
    },

    decide: ({ id, ok }) => this.decide(id, Boolean(ok), ok ? 'Approved in the app.' : 'Declined in the app.'),
    order: ({ intent }) => this.orders.submit([readIntent(intent)], { kind: 'user', label: 'You' }),
    support: ({ exchange, symbol }) => this.markets.support(exchange, symbol),
    cancelOrder: ({ id }) => this.orders.cancel(id),
    strategyStart: ({ id }) => this.strategies.start(id),
    strategyStop: ({ id }) => this.strategies.stop(id, 'Stopped by you'),
    recordingStart: ({ exchange, symbol }) => this.recorder.start(exchange, symbol),
    recordingStop: ({ exchange, symbol }) => this.recorder.stop(exchange, symbol),
    recordingDelete: ({ exchange, symbol }) => this.recorder.remove(exchange, symbol),
    saveRecordingLimit: ({ gb }) => {
      if (!(Number(gb) > 0)) throw new Error('The limit must be more than zero');
      this.settings.recordingLimitGb = Number(gb);
      this.saveSettings();
    },
    removeWatch: ({ id }) => this.watches.remove(id),
    halt: () => this.halt('You pressed halt', 'user'),
    resume: () => {
      this.settings.halted = undefined;
      this.saveSettings();
    },

    saveAccount: async ({ account, secrets }) => {
      const limits = checkedLimits(account.limits);
      const old = this.settings.accounts.find((a) => a.id === account.id);
      // A form may be older than the count, so the count is always the engine's own.
      limits.lossCount = limits.totalLossUsd && old?.limits.totalLossUsd ? old.limits.lossCount : undefined;
      if (limits.totalLossUsd && account.env !== 'paper' && Markets.isPrediction(account.exchange)) throw new Error('Real prediction market accounts cannot use the total-loss stop yet, because their shares are not counted in the value of the account');
      if (account.proxy !== 'none') account.proxy = this.knownProxy(account.proxy);
      if (!Markets.exists(account.exchange)) throw new Error(`Unknown exchange "${account.exchange}"`);
      if (this.settings.accounts.some((a) => a.id !== account.id && a.name.toLowerCase() === account.name.toLowerCase())) throw new Error('Another account already has this name');
      if (old && !secrets) {
        const moved = old.proxy !== account.proxy;
        Object.assign(old, { name: account.name, limits, proxy: account.proxy });
        if (moved) await this.orders.reroute(old.id, this.routeOf(old));
        this.orders.updateLimits(old.id, limits);
        this.orders.find(old.id).config.name = account.name;
      } else {
        const next = { ...account, limits };
        this.settings.accounts = [...this.settings.accounts.filter((a) => a.id !== account.id), next];
        if (secrets) this.secrets[`account:${account.id}`] = secrets;
        this.connectAccount(account.id);
      }
      this.saveSettings();
      await this.orders.refresh(account.id);
      return this.orders.views().find((v) => v.id === account.id);
    },
    /** After a deposit or a withdrawal, or to trade again once the stop was reached. */
    restartLossCount: async ({ id }) => {
      const a = this.settings.accounts.find((x) => x.id === id);
      if (!a) throw new Error('No such account');
      a.limits = { ...a.limits, lossCount: undefined };
      this.orders.lossStop.forget(id);
      this.orders.updateLimits(id, a.limits);
      this.saveSettings();
      await this.orders.refresh(id);
    },
    removeAccount: async ({ id }) => {
      for (const s of this.strategies.views.values()) if (s.accounts.includes(id)) {
        this.strategies.stop(s.id, 'Stopped because one of its accounts was removed');
        s.accounts = s.accounts.filter((a) => a !== id);
      }
      await this.orders.removeAccount(id);
      this.guard.removed(id);
      this.settings.accounts = this.settings.accounts.filter((a) => a.id !== id);
      this.store.remove(`paper-${id}.json`);
      delete this.secrets[`account:${id}`];
      this.saveSettings();
    },
    saveProvider: ({ provider, secrets }) => {
      this.settings.providers = [...this.settings.providers.filter((p) => p.id !== provider.id), provider];
      this.settings.activeProvider = provider.id;
      if (secrets) this.secrets[`provider:${provider.id}`] = secrets;
      this.saveSettings();
    },
    /** Gives the address to open. chatgptFinished then waits until the user has answered in the browser. */
    chatgptStart: () => this.chatgpt.start(),
    chatgptFinished: () => this.chatgpt.finished(),
    chatgptCancel: () => this.chatgpt.cancel(),
    chatgptSignOut: async () => {
      this.settings.providers = this.settings.providers.filter((p) => p.kind !== 'chatgpt');
      if (!this.settings.providers.some((p) => p.id === this.settings.activeProvider)) this.settings.activeProvider = this.settings.providers[0]?.id;
      return { confirmed: await this.chatgpt.signOut() };
    },
    useProvider: ({ id }) => {
      this.settings.activeProvider = id;
      this.saveSettings();
    },
    saveProxy: async ({ proxy, secrets }) => {
      const parsed = parseProxy(String(proxy.url));
      const name = String(proxy.name ?? '').trim() || parsed.url.replace(/^https?:\/\//, '');
      const all = this.settings.proxies ?? [];
      if (all.some((p) => p.id !== proxy.id && p.name.toLowerCase() === name.toLowerCase())) throw new Error('Another proxy already has this name');
      const next: ProxyConfig = { id: String(proxy.id), name, url: parsed.url, user: proxy.user || undefined };
      const kept = secrets ?? this.secrets[`proxy:${next.id}`];
      await checkProxy(proxyUrl({ ...this.settings, proxies: [next] }, { [`proxy:${next.id}`]: kept ?? {} }, next.id)!);
      this.settings.proxies = all.some((p) => p.id === next.id) ? all.map((p) => (p.id === next.id ? next : p)) : [...all, next];
      if (secrets) this.secrets[`proxy:${next.id}`] = secrets;
      this.saveSettings();
      await this.applyProxies();
    },
    removeProxy: ({ id }) => {
      const uses = proxyUses(this.settings, id);
      if (uses.length) throw new Error(`Still used for ${uses.join(', ')}. Choose something else there first.`);
      this.settings.proxies = this.settings.proxies?.filter((p) => p.id !== id);
      delete this.secrets[`proxy:${id}`];
      this.saveSettings();
    },
    panelAccess: ({ mode, add, remove }) => {
      const now = this.settings.panelAccess ?? PANEL_ACCESS;
      if (mode !== undefined && !['off', 'sites', 'all'].includes(mode)) throw new Error('Choose blocked, allowed sites or everything');
      if (add) this.allowSites([String(add)]);
      const { sites } = this.settings.panelAccess ?? now;
      this.settings.panelAccess = { mode: mode ?? now.mode, sites: sites.filter((s) => s !== remove) };
      this.saveSettings();
    },
    useProxy: async (a) => {
      if ('exchanges' in a) this.settings.exchangeProxy = this.knownProxy(a.exchanges);
      if ('other' in a) this.settings.otherProxy = this.knownProxy(a.other);
      this.saveSettings();
      await this.applyProxies();
    },
    /** Tries the exchanges the user has accounts on: a request, and a live stream, which some proxies block. */
    testProxy: async ({ id }) => {
      const url = proxyUrl(this.settings, this.secrets, this.knownProxy(id))!;
      await checkProxy(url);
      const route = ccxtRoute(url);
      const names = [...new Set(this.settings.accounts.map((a) => a.exchange))].filter((e) => !Markets.isPrediction(e)).slice(0, 5);
      return Promise.all((names.length ? names : ['okx']).map((exchange) => tryExchange(exchange, route)));
    },
    /** OpenRouter lists its models to anyone, so a wrong key has to be found another way. */
    checkKey: async ({ provider, key }) => {
      const r = await fetch(`${provider.baseUrl}/key`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
      if (!r) return { error: `${provider.name} did not answer. Check your connection.` };
      return r.status === 401 || r.status === 403 ? { error: `${provider.name} does not accept this key.` } : {};
    },
    listModels: async ({ provider, key }) => {
      try {
        return { models: await makeProvider(provider, key ?? this.keyOf(provider)).models() };
      } catch (e) {
        return { error: explain(e) };
      }
    },
    saveMcp: async ({ servers, id, secrets }) => {
      if (id && secrets) this.secrets[`mcp:${id}`] = secrets;
      this.settings.mcp = servers;
      this.saveSettings();
      await this.mcp.sync(servers);
    },
    saveTelegram: async ({ secrets, alerts, approvals }) => {
      const old = this.settings.telegram;
      if (secrets) {
        const bot = await this.telegram.check(String(secrets.token));
        this.secrets.telegram = { token: String(secrets.token) };
        this.settings.telegram = { bot, alerts: true, approvals: true };
        this.telegram.start();
      } else if (old) this.settings.telegram = { ...old, alerts: Boolean(alerts ?? old.alerts), approvals: Boolean(approvals ?? old.approvals) };
      this.saveSettings();
    },
    testTelegram: () => this.telegram.test(),
    removeTelegram: () => {
      this.telegram.stop();
      this.settings.telegram = undefined;
      delete this.secrets.telegram;
      this.saveSettings();
    },
    olderCandles: ({ exchange, symbol, timeframe, before }) => this.markets.older(exchange, symbol, timeframe, Number(before)),
    timeframes: ({ exchange }) => this.markets.timeframes(exchange),
    setChart: ({ deskId, id, props }) => {
      const w = this.desk(deskId).widgets.find((x) => x.id === id && x.kind === 'chart');
      if (!w) return;
      const patch = cleanChartProps(props);
      const said = Object.entries(patch).map(([k, v]) => `${k} ${k === 'indicators' ? (v as Indicator[]).map(indicatorName).join(', ') || 'none' : v}`).join(', ');
      w.props = { ...w.props, ...patch, focus: undefined };
      this.dirty.add('desks');
      this.userDid(deskId, w.props.exchange, w.props.symbol, `set ${said}`, false);
    },
    screen: ({ rows }) => {
      if (Number.isInteger(rows) && rows > 0 && rows < 500) this.rows = rows;
    },
    /** The answer of the window to `look`. */
    looked: ({ id, seen }) => {
      if (seen?.picture !== undefined && (typeof seen.picture !== 'string' || seen.picture.length > MAX_FILE_BYTES)) seen = { ...seen, picture: undefined, noPicture: 'The picture was too large.' };
      this.looks.get(id)?.(seen);
    },
    /** Where the user has scrolled to. It reaches the AI with the next message, and is not worth saving. */
    chartView: ({ deskId, id, view }) => {
      const w = this.desk(deskId).widgets.find((x) => x.id === id && x.kind === 'chart');
      if (!w || ![view.from, view.to, view.low, view.high].every(Number.isFinite)) return;
      this.chartViews.set(id, { from: view.from, to: view.to, low: Number(view.low.toPrecision(7)), high: Number(view.high.toPrecision(7)), selected: view.selected });
    },
    saveDrawing: ({ deskId, exchange, symbol, drawing }) => {
      const list = this.desk(deskId).drawings?.[`${exchange}|${symbol}`] ?? [];
      const old = list.find((d) => d.id === drawing.id);
      if (!old && !/^draw_[\w-]{4,40}$/.test(drawing.id)) throw new Error('Bad drawing id');
      const next = cleanDrawing(drawing, drawing.id, old?.by ?? (drawing.by === 'ai' ? 'ai' : 'user'));
      this.setDrawings(deskId, exchange, symbol, old ? list.map((d) => (d.id === old.id ? next : d)) : [...list, next]);
      this.userDid(deskId, exchange, symbol, `${old ? 'changed' : 'drew'} ${describeDrawing(next, Date.now())} (id ${next.id})`, true);
    },
    removeDrawing: ({ deskId, exchange, symbol, id }) => {
      const list = this.desk(deskId).drawings?.[`${exchange}|${symbol}`] ?? [];
      const old = list.find((d) => d.id === id);
      if (!old) return;
      this.setDrawings(deskId, exchange, symbol, list.filter((d) => d !== old));
      this.userDid(deskId, exchange, symbol, `removed ${describeDrawing(old, Date.now())}`, true);
    },
    clearDrawings: ({ deskId, exchange, symbol }) => {
      this.setDrawings(deskId, exchange, symbol, []);
      this.userDid(deskId, exchange, symbol, 'cleared all drawings', true);
    },
    /** From the chart: tell me, or let the AI act on my own words, when the price gets somewhere. */
    chartAlert: ({ deskId, exchange, symbol, drawing, price, last, prompt }) => {
      const d = drawing ? this.desk(deskId).drawings?.[`${exchange}|${symbol}`]?.find((x) => x.id === drawing) : undefined;
      if (drawing && !d) throw new Error('This drawing is gone');
      const task = prompt?.trim() ? String(prompt).trim().slice(0, 1000) : undefined;
      return this.watches.add({
        deskId, once: true, action: task ? 'wake' : 'notify', prompt: task && `In the user's words: ${task}`,
        name: d ? `${symbol}: ${drawingName(d)}` : `${symbol} at ${price}`,
        condition: d ? { kind: 'drawing', exchange, symbol, drawing: d.id, direction: 'any' } : { kind: 'price', exchange, symbol, op: Number(price) > Number(last) ? 'above' : 'below', value: Number(price) },
      });
    },
    saveUsage: ({ allowed }) => void this.usage.choose(Boolean(allowed)),
    clearLook: () => this.custom.choose({ theme: 'dark' }),
    chooseCustom: ({ theme, layout }) => this.custom.choose({ ...(theme !== undefined && { theme: String(theme) }), ...(layout !== undefined && { layout: String(layout) }) }),
    saveKeys: ({ keys }) => this.custom.saveKeys(keys),
    share: ({ name, parts, deskId }) => {
      const title = String(name ?? '').trim().slice(0, 60) || 'My workspace';
      const { shared, left } = share(this.custom, title, parts, deskId && this.desk(deskId));
      return { file: this.custom.saveShared(title, shared), left };
    },
    readShared: ({ text }) => describeShared(readShared(String(text)), this.settings.panelAccess ?? PANEL_ACCESS),
    /** The user read what is inside, and chose the parts they want. */
    takeShared: ({ text, parts }) => {
      const { widgets, name, sites } = takeOver(this.custom, readShared(String(text)), parts);
      if (sites.length && this.settings.panelAccess?.mode !== 'all') this.allowSites(sites);
      if (!widgets) return {};
      const id = this.rpc.addDesk({}) as string;
      this.desk(id).name = name!;
      this.layout(id, widgets, 'replace');
      return { deskId: id };
    },
    /** The limits window is closed, with or without a change. */
    limitsDone: ({ id }) => {
      const open = this.asks.get(id);
      if (!open) return;
      const { name, limits } = this.orders.find(open.ask.account).config;
      open.done(JSON.stringify(limits) === open.before ? `The user closed the window and left the limits of ${name} as they were. Do not ask again unless they bring it up.` : `The user changed the limits of ${name}. They are now ${JSON.stringify(limits)}. If they asked for an order that did not fit before, you may send it now as they asked for it.`);
    },
    saveMemory: ({ kind, text }) => this.memory.save(memoryKind(kind), String(text)),
    decideMemory: ({ kind, text, keep }) => this.memory.decide(memoryKind(kind), String(text), Boolean(keep)),
    saveHeartbeat: ({ minutes, from, to }) => {
      for (const t of [from, to]) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error('Times look like 08:30');
      const m = Math.round(Number(minutes) || 0);
      this.settings.heartbeat = { minutes: m <= 0 ? 0 : Math.max(15, Math.min(1440, m)), from, to };
      this.saveSettings();
    },
    switchHook: ({ id, on }) => this.hooks.turn(String(id), Boolean(on)),
    deleteHook: ({ id }) => void this.hooks.remove(String(id)),
    saveGuard: ({ on, pct }) => {
      const p = Number(pct);
      if (!(p >= 0.1 && p <= 50)) throw new Error('Choose between 0.1 and 50 percent');
      this.settings.guard = { on: Boolean(on), pct: p };
      this.saveSettings();
    },
    saveRunning: ({ resume, awake }) => {
      if (resume !== undefined) this.settings.resumeStrategies = Boolean(resume);
      if (awake !== undefined) this.settings.keepAwake = Boolean(awake);
      this.saveSettings();
    },
    saveWakes: ({ value }) => {
      this.settings.maxWakesPerHour = Math.max(0, Math.min(120, Math.round(Number(value) || 0)));
      this.saveSettings();
    },
  };

  /** Read-only calls a custom panel may make. An order from a panel always asks, because the AI wrote the button. */
  async panel(deskId: string, method: string, args: any): Promise<unknown> {
    if (method === 'arbitrage' || method === 'funding' || method === 'metricHistory') return this.rpc[method](args);
    if (method === 'accounts') return this.orders.views();
    if (method === 'orders') return this.orders.records.slice(-100);
    if (method === 'strategies') return [...this.strategies.views.values()].map(({ code, log, ...s }) => s);
    if (method === 'order') {
      const intent = readIntent(args);
      const ok = await this.approve({ kind: 'order', title: `A custom panel wants to ${intent.side} ${intent.symbol}`, deskId, lines: [{ label: String(intent.account), value: describeOrder(intent) }] });
      if (!ok) throw new Error('Not approved');
      return this.orders.submit([intent], { kind: 'user', label: 'You, from a panel' });
    }
    throw new Error(`Panels cannot call "${method}"`);
  }

  async close() {
    clearInterval(this.flusher);
    clearInterval(this.equityTimer);
    clearInterval(this.heartbeatTimer);
    clearInterval(this.eventTimer);
    this.custom.close();
    this.guard.close();
    clearTimeout(this.startTimer);
    this.hooks.close();
    this.journal.close();
    this.usage.close();
    this.chatgpt.cancel();
    for (const t of this.followers.values()) clearTimeout(t);
    this.flush();
    this.store.write('desks.json', this.desks);
    for (const a of this.agents.values()) a.stop();
    this.telegram.stop();
    this.strategies.close();
    this.watches.close();
    await this.recorder.close();
    this.news.close();
    await Promise.allSettled([this.orders.close(), this.mcp.close(), this.markets.close()]);
  }
}

const lastWrote = (d: Desk) => d.chat.findLast((c) => c.role === 'user')?.time ?? 0;
const memoryKind = (v: unknown): MemoryKind => (v === 'lessons' ? 'lessons' : 'you');

export function checkedLimits(raw: any): Limits {
  const positive = (v: unknown, name: string) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be zero or more`);
    return n;
  };
  return {
    mode: raw.mode === 'auto' ? 'auto' : 'ask',
    maxOrderUsd: positive(raw.maxOrderUsd, 'Largest order'),
    maxDailyUsd: positive(raw.maxDailyUsd, 'Daily total'),
    maxDailyLossUsd: positive(raw.maxDailyLossUsd, 'Daily loss stop'),
    totalLossUsd: positive(raw.totalLossUsd ?? 0, 'Total-loss stop') || undefined,
    lossCount: raw.totalLossUsd ? raw.lossCount : undefined,
    maxOrdersPerMinute: positive(raw.maxOrdersPerMinute, 'Orders a minute'),
    maxLeverage: Math.max(1, positive(raw.maxLeverage ?? 3, 'Largest leverage')),
    allowedSymbols: (raw.allowedSymbols ?? []).map((s: unknown) => String(s).trim().toUpperCase()).filter(Boolean),
  };
}
