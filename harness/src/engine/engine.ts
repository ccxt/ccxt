import fs from 'node:fs';
import path from 'node:path';
import type { Approval, Desk, Limits, Notice, OrderRecord, PanelSpec, Secrets, Settings, Snapshot, WidgetSpec } from '../shared/types';
import { Agent, explain } from './agent/agent';
import { makeProvider, PRESETS } from './agent/providers';
import { buildTools, external, compareMarkets, scanArbitrage, searchPrediction } from './agent/tools';
import { Markets, parseTopic } from './markets';
import { Mcp } from './mcp';
import { News } from './news';
import { readFiles } from '../shared/files';
import { readFeed, type FeedItem } from '../shared/feed';
import { describeOrder, readIntent } from '../shared/order';
import { Orders } from './orders';
import { Recorder } from './recorder';
import { Store, uid } from './store';
import { Strategies } from './strategies';
import { Telegram } from './telegram';
import { Watches } from './watches';

const APPROVAL_MS = 10 * 60_000;

export const PAPER_LIMITS: Limits = { mode: 'auto', maxOrderUsd: 5000, maxDailyUsd: 1_000_000, maxDailyLossUsd: 2000, maxOrdersPerMinute: 60, maxLeverage: 10, allowedSymbols: [] };
/** Real accounts start strict. The user loosens them on purpose. */
export const LIVE_LIMITS: Limits = { mode: 'ask', maxOrderUsd: 25, maxDailyUsd: 250, maxDailyLossUsd: 25, maxOrdersPerMinute: 10, maxLeverage: 3, allowedSymbols: [] };

export type Emit = (event: string, payload: unknown) => void;

/** Everything except windows and key storage. Runs in its own process, so a frozen interface cannot stop a strategy. */
export class Engine {
  readonly store: Store;
  readonly markets = new Markets();
  readonly orders: Orders;
  readonly strategies: Strategies;
  readonly recorder: Recorder;
  readonly watches: Watches;
  readonly news: News;
  readonly mcp: Mcp;
  readonly telegram: Telegram;
  settings: Settings;
  private desks: Desk[];
  private agents = new Map<string, Agent>();
  private panels: PanelSpec[] = [];
  private approvals = new Map<string, { approval: Approval; settle: (ok: boolean, how?: string) => void }>();
  private notices: Notice[];
  private equity: [number, number][];
  private wakes: number[] = [];
  private tools: ReturnType<typeof buildTools>;
  private feeds = new Map<string, { count: number; stop: () => void }>();
  private feedCache = new Map<string, { time: number; items: Promise<FeedItem[]> }>();
  private dirty = new Set<string>();
  private flusher = setInterval(() => this.flush(), 200);
  private equityTimer = setInterval(() => this.recordEquity(), 60_000);

  constructor(dir: string, private secrets: Secrets, private playbookDir: string, private emit: Emit) {
    this.store = new Store(dir);
    this.settings = this.store.read<Settings>('settings.json', {
      accounts: [
        { id: 'paper_okx', name: 'Paper OKX', exchange: 'okx', env: 'paper', limits: PAPER_LIMITS, paperStart: { USDT: 10_000 } },
        { id: 'paper_kucoin', name: 'Paper KuCoin', exchange: 'kucoin', env: 'paper', limits: PAPER_LIMITS, paperStart: { USDT: 10_000 } },
      ],
      providers: [],
      mcp: [],
      maxWakesPerHour: 12,
    });
    this.desks = this.store.read<Desk[]>('desks.json', []);
    if (!this.desks.length) this.desks = [this.blankDesk('New desk')];
    this.notices = this.store.readLines<Notice>('notices.jsonl', 100);
    this.equity = this.store.readLines<[number, number]>('equity.jsonl', 5000);
    for (const f of this.store.list('panels')) {
      const p = f.endsWith('.json') ? this.store.read<PanelSpec | undefined>(`panels/${f}`, undefined) : undefined;
      if (p) this.panels.push(p);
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
    this.orders = new Orders(this.store, this.markets, {
      settings: () => this.settings,
      approve: (r) => this.approve(r),
      carriedOut: (text) => this.telegram.outcome(text),
      notice: (...a) => this.notice(...a),
      changed: (what) => this.dirty.add(what),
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
    }, this.recorder);
    this.mcp = new Mcp(() => this.dirty.add('mcp'), (id) => this.secrets[`mcp:${id}`] ?? {});
    const mcpReady = this.mcp.sync(this.settings.mcp);
    this.watches = new Watches(this.store, this.markets, {
      changed: () => this.dirty.add('watches'),
      mcpEvents: async (c, cb) => {
        await mcpReady;
        return this.mcp.subscribe(c.server, c.event, c.arguments, cb);
      },
      fired: (watch, text, outside) => {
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
      draw: (deskId, exchange, symbol, drawings, mode) => {
        const desk = this.desk(deskId);
        const key = `${exchange}|${symbol}`;
        const all = [...(mode === 'add' ? (desk.drawings?.[key] ?? []) : []), ...drawings].slice(-24);
        desk.drawings = { ...desk.drawings, [key]: all };
        if (!all.length) delete desk.drawings[key];
        this.dirty.add('desks');
        return all.length;
      },
      savePanel: (id, title, html) => this.savePanel(id, title, html),
      setLook: (look) => {
        this.settings.look = look;
        this.saveSettings();
      },
      playbook: (name) => this.playbook(name),
      savePlaybook: (name, text) => {
        if (fs.existsSync(path.join(this.playbookDir, `${name}.md`))) throw new Error(`"${name}" is a built-in playbook. Choose another name.`);
        this.store.writeText(`playbooks/${name}.md`, text);
        this.dirty.add('playbooks');
      },
      remember: (fact) => this.store.writeText('notes.md', `${(this.store.readText('notes.md') ?? '').slice(-6000)}- ${fact.replace(/\s+/g, ' ')}\n`),
      addPaperAccount: (exchange, name, start) => {
        if (this.settings.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) throw new Error(`There is already an account called "${name}"`);
        const id = uid('paper');
        this.settings.accounts.push({ id, name, exchange, env: 'paper', limits: PAPER_LIMITS, paperStart: start });
        this.saveSettings();
        this.connectAccount(id);
        return id;
      },
    });
    for (const d of this.desks) this.agent(d.id);
    this.telegram.start();
  }

  private blankDesk(name: string): Desk {
    return { id: uid('desk'), name, state: 'idle', widgets: [], chat: [], usage: { input: 0, output: 0, cached: 0 } };
  }

  private desk(id: string) {
    const d = this.desks.find((x) => x.id === id);
    if (!d) throw new Error('No such desk');
    return d;
  }

  private agent(deskId: string) {
    let a = this.agents.get(deskId);
    if (!a) {
      a = new Agent(deskId, this.store, {
        provider: () => {
          const config = this.settings.providers.find((p) => p.id === this.settings.activeProvider);
          return config && { config, key: this.secrets[`provider:${config.id}`]?.apiKey ?? '' };
        },
        notes: () => this.store.readText('notes.md') ?? '',
        state: (id) => this.deskState(id),
        tools: this.tools,
        chat: (id, item) => {
          const desk = this.desk(id);
          const at = desk.chat.findIndex((c) => c.id === item.id);
          if (at >= 0) desk.chat[at] = item;
          else desk.chat = [...desk.chat, item].slice(-400);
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
  private deskState(deskId: string) {
    const desk = this.desk(deskId);
    return {
      time: new Date().toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      halted: this.settings.halted?.reason,
      accounts: this.orders.views().map((a) => ({ name: a.name, exchange: a.exchange, env: a.env, equityUsd: Math.round(a.equityUsd * 100) / 100, mode: a.limits.mode, maxOrderUsd: a.limits.maxOrderUsd, error: a.error })),
      strategies: [...this.strategies.views.values()].filter((s) => s.deskId === deskId).map((s) => ({ id: s.id, name: s.name, status: s.status, metrics: s.metrics, error: s.error })),
      watches: this.watches.all.filter((w) => w.deskId === deskId).map((w) => ({ id: w.id, name: w.name, condition: w.condition, action: w.action, error: w.error })),
      recording: this.recorder.views().filter((r) => r.on).map((r) => `${r.symbol} on ${r.exchange}`),
      layout: desk.widgets.map((w) => ({ kind: w.kind, props: w.props, x: w.x, y: w.y, w: w.w, h: w.h })),
      drawings: desk.drawings,
      mcpServers: this.mcp.views().map((m) => ({ name: m.name, status: m.status, tools: m.tools, events: m.events })),
      playbooks: this.playbooks().map((p) => `${p.name}: ${p.summary}`),
    };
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

  private connectAccount(id: string) {
    const config = this.settings.accounts.find((a) => a.id === id)!;
    try {
      this.orders.setAccount(config, this.secrets[`account:${id}`]);
    } catch (e: any) {
      this.notice('warn', `Could not open ${config.name}`, e.message);
    }
  }

  private saveSettings() {
    this.store.write('settings.json', this.settings);
    this.dirty.add('settings');
  }

  private layout(deskId: string, widgets: Omit<WidgetSpec, 'id'>[], mode: 'replace' | 'add') {
    const desk = this.desk(deskId);
    const made = widgets.map((w) => ({ ...w, props: w.props ?? {}, id: uid('w') }));
    if (mode === 'add') {
      const bottom = Math.max(0, ...desk.widgets.map((w) => w.y + w.h));
      const hits = (a: any, b: any) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      if (made.some((m) => desk.widgets.some((d) => hits(m, d)))) made.forEach((m) => (m.y += bottom));
      desk.widgets = [...desk.widgets, ...made];
    } else desk.widgets = made;
    this.dirty.add('desks');
    return made.map((w) => ({ id: w.id, kind: w.kind }));
  }

  private savePanel(id: string | undefined, title: string, html: string) {
    const old = id ? this.panels.find((p) => p.id === id) : undefined;
    if (id && !old) throw new Error(`No panel "${id}"`);
    const panel: PanelSpec = { id: old?.id ?? uid('panel'), title, html, version: (old?.version ?? 0) + 1 };
    this.panels = [...this.panels.filter((p) => p.id !== panel.id), panel];
    this.store.write(`panels/${panel.id}.json`, panel);
    this.emit('panels', this.panels);
    return { id: panel.id, version: panel.version };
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
    this.wakes = this.wakes.filter((t) => t > Date.now() - 3_600_000);
    if (this.wakes.length >= this.settings.maxWakesPerHour) {
      this.notice('warn', 'The AI was not woken', `It already woke ${this.wakes.length} times in the last hour, which is your limit. The event was: ${text.slice(0, 200)}`, deskId);
      return;
    }
    this.wakes.push(Date.now());
    const agent = this.agent(deskId);
    agent.say('event', text.replace(/<[^>]+>/g, '').trim().slice(0, 600));
    agent.send({ text, attended: false, external: outside });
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
    }
  }

  private recordings() {
    return { markets: this.recorder.views(), usedBytes: this.recorder.used() };
  }

  snapshot(): Snapshot {
    return {
      settings: this.settings, desks: this.deskViews(), accounts: this.orders.views(), strategies: [...this.strategies.views.values()], watches: this.watches.all,
      approvals: [...this.approvals.values()].map((a) => a.approval), notices: this.notices, orders: this.orders.records.slice(-200), news: this.news.items.slice(0, 100),
      mcp: this.mcp.views(), telegram: this.telegram.view, panels: this.panels, playbooks: this.playbooks(), equity: this.equity, recordings: this.recordings(),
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
      if (desk.name === 'New desk') desk.name = title.replace(/\s+/g, ' ').slice(0, 38) + (title.length > 38 ? '…' : '');
      // Someone else may have written the file, so it counts as outside text, like a web page.
      agent.send({ text: clean || 'I attached this. What does it mean for my trading?', attended: true, external: files.length > 0, files });
      this.dirty.add('desks');
    },
    stopAgent: ({ deskId }) => {
      for (const a of [...this.approvals.values()]) if (a.approval.deskId === deskId) a.settle(false);
      this.agent(deskId).stop();
    },
    addDesk: () => {
      const d = this.blankDesk('New desk');
      this.desks.push(d);
      this.agent(d.id);
      this.dirty.add('desks');
      this.emit('chatReset', { deskId: d.id });
      return d.id;
    },
    renameDesk: ({ deskId, name }) => {
      this.desk(deskId).name = String(name).trim().slice(0, 60) || 'Desk';
      this.dirty.add('desks');
    },
    removeDesk: async ({ deskId }) => {
      this.agent(deskId).stop();
      this.agents.delete(deskId);
      for (const s of [...this.strategies.views.values()].filter((x) => x.deskId === deskId)) await this.strategies.remove(s.id);
      for (const w of this.watches.all.filter((x) => x.deskId === deskId)) this.watches.remove(w.id);
      this.desks = this.desks.filter((d) => d.id !== deskId);
      this.store.remove(`chats/${deskId}.json`);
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
      if (!Markets.exists(account.exchange)) throw new Error(`Unknown exchange "${account.exchange}"`);
      if (this.settings.accounts.some((a) => a.id !== account.id && a.name.toLowerCase() === account.name.toLowerCase())) throw new Error('Another account already has this name');
      if (old && !secrets) {
        Object.assign(old, { name: account.name, limits });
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
    removeAccount: async ({ id }) => {
      for (const s of this.strategies.views.values()) if (s.accounts.includes(id)) {
        this.strategies.stop(s.id, 'Stopped because one of its accounts was removed');
        s.accounts = s.accounts.filter((a) => a !== id);
      }
      await this.orders.removeAccount(id);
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
    useProvider: ({ id }) => {
      this.settings.activeProvider = id;
      this.saveSettings();
    },
    /** OpenRouter lists its models to anyone, so a wrong key has to be found another way. */
    checkKey: async ({ provider, key }) => {
      const r = await fetch(`${provider.baseUrl}/key`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
      if (!r) return { error: `${provider.name} did not answer. Check your connection.` };
      return r.status === 401 || r.status === 403 ? { error: `${provider.name} does not accept this key.` } : {};
    },
    listModels: async ({ provider, key }) => {
      try {
        return { models: await makeProvider(provider, key ?? this.secrets[`provider:${provider.id}`]?.apiKey ?? '').models() };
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
    clearDrawings: ({ deskId, exchange, symbol }) => {
      const desk = this.desk(deskId);
      const { [`${exchange}|${symbol}`]: _, ...rest } = desk.drawings ?? {};
      desk.drawings = rest;
      this.dirty.add('desks');
    },
    clearLook: () => {
      this.settings.look = undefined;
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
    maxOrdersPerMinute: positive(raw.maxOrdersPerMinute, 'Orders a minute'),
    maxLeverage: Math.max(1, positive(raw.maxLeverage ?? 3, 'Largest leverage')),
    allowedSymbols: (raw.allowedSymbols ?? []).map((s: unknown) => String(s).trim().toUpperCase()).filter(Boolean),
  };
}
