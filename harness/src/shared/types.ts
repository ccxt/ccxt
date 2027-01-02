import type { Drawing } from './chart';
import type { CustomView, LimitsAsk } from './custom';
import type { RecordingView } from './recording';
// Types shared by the engine process, the Electron shell and the interface.

export type Side = 'buy' | 'sell';
import type { Look } from './look';

export type AccountEnv = 'paper' | 'sandbox' | 'demo' | 'live';

/** Set by the user in Settings. No tool can change these, so the AI cannot widen its own mandate. */
export interface Limits {
  /** ask: every order waits for a click. auto: orders inside the limits go straight through. */
  mode: 'ask' | 'auto';
  maxOrderUsd: number;
  maxDailyUsd: number;
  /** Stop opening new risk once the account is down this much since midnight UTC. */
  maxDailyLossUsd: number;
  maxOrdersPerMinute: number;
  /** Once the account has lost this much since the count began, close everything and stop. 0 or missing is off. */
  totalLossUsd?: number;
  /** Kept by the engine, never taken from a form. */
  lossCount?: LossCount;
  /** For derivatives and borrowing. Order values above always count in full, whatever the leverage. */
  maxLeverage: number;
  /** Empty means every market. Accepts "BTC/USDT", "ETH/*" or "*\/USDT". */
  allowedSymbols: string[];
}

/** What the total-loss stop counts from. Kept with the limits, so that no file on the computer switches it off. */
export interface LossCount {
  from: number;
  since: number;
  /** What was already held then. It is never sold. */
  held: Record<string, number>;
  /** The limit was reached. Nothing new is opened until the user starts the count again. */
  hit?: { time: number; lostUsd: number; done?: boolean };
}

export interface AccountConfig {
  id: string;
  name: string;
  exchange: string;
  env: AccountEnv;
  limits: Limits;
  paperStart?: Record<string, number>;
  /** A proxy of its own, or 'none' for a direct connection. Missing means the one chosen for all exchanges. */
  proxy?: string;
}

/** An exit attached to an entry. It becomes active once the entry fills, and closes what was bought or sold. */
export interface Exit {
  triggerPrice: number;
  /** With a price the exit is a limit order, without one it goes at market. */
  price?: number;
}

/** `type` is how the order executes. The optional fields say when, and under which conditions. */
export interface OrderIntent {
  account: string;
  symbol: string;
  side: Side;
  type: 'market' | 'limit';
  amount: number;
  price?: number;
  reduceOnly?: boolean;
  postOnly?: boolean;
  /** Waits until the market reaches this price, then sends the order. */
  triggerPrice?: number;
  triggerDirection?: 'above' | 'below';
  /** Closes something already held, once the market moves against it or reaches a target. */
  stopLossPrice?: number;
  takeProfitPrice?: number;
  /** Follows the best price at this distance and fires when the market turns by that much. */
  trailingPercent?: number;
  trailingAmount?: number;
  /** The trailing only starts once the market has reached this price. */
  trailingTriggerPrice?: number;
  stopLoss?: Exit;
  takeProfit?: Exit;
  timeInForce?: 'GTC' | 'IOC' | 'FOK' | 'GTD';
  /** For GTD, in ms. */
  expiresAt?: number;
  /** Shows only this much of a limit order in the book. */
  icebergAmount?: number;
  leverage?: number;
  marginMode?: 'cross' | 'isolated';
  /** For accounts that hold a long and a short in one market at the same time. */
  hedged?: boolean;
  /** Anything else this exchange accepts, passed on as it is. */
  exchangeParams?: Record<string, string | number | boolean>;
  reason?: string;
}

/** Conditional orders often live in a list of their own at the exchange, so reading or canceling them has to say so. */
export type OrderKind = 'trigger' | 'trailing';

/** What one exchange accepts on one market, as far as CCXT knows. */
export interface OrderSupport {
  market: 'spot' | 'swap' | 'future' | 'option' | 'prediction';
  /** False when CCXT has no details for this market. Everything is then allowed, and the exchange decides. */
  known: boolean;
  trigger: boolean;
  stopLoss: boolean;
  takeProfit: boolean;
  /** A stop loss and a take profit in one order, where one cancels the other. */
  both: boolean;
  attached: boolean;
  trailing: boolean;
  iceberg: boolean;
  timeInForce: string[];
  leverage: boolean;
  maxLeverage?: number;
  marginMode: boolean;
  contractSize?: number;
  settle?: string;
  inverse?: boolean;
  expiry?: number;
  /** It pays funding like a perpetual, whatever its type and expiry say. */
  funding?: boolean;
  strike?: number;
  optionType?: string;
  minAmount?: number;
}

export interface OrderRecord extends OrderIntent {
  id: string;
  exchangeId?: string;
  status: 'open' | 'filled' | 'canceled' | 'rejected';
  filled: number;
  average?: number;
  feeUsd: number;
  valueUsd: number;
  source: string;
  /** Who sent it, and from which desk, so news about it goes back there. Missing on orders of earlier versions. */
  origin?: 'user' | 'agent' | 'strategy';
  deskId?: string;
  error?: string;
  time: number;
  kind?: OrderKind;
  /** Where a trailing order would fire right now, if known. */
  level?: number;
  /** It closed or protected something when it was sent. */
  reducing?: boolean;
  /** When the last fill was seen. A resting order can fill long after it was placed. */
  filledAt?: number;
}

export interface Position {
  symbol: string;
  amount: number;
  entry: number;
  mark: number;
  unrealizedUsd: number;
  leverage?: number;
  liquidation?: number;
  expiry?: number;
  marginMode?: 'cross' | 'isolated';
  /** The account can hold a long and a short in this market at once. */
  hedged?: boolean;
}

export interface AccountView {
  id: string;
  name: string;
  exchange: string;
  env: AccountEnv;
  limits: Limits;
  equityUsd: number;
  dayStartUsd: number;
  usedTodayUsd: number;
  balances: { asset: string; total: number; free: number; usd: number }[];
  positions: Position[];
  openOrders: OrderRecord[];
  error?: string;
}

export type InputSpec = {
  id: string;
  kind: 'ticker' | 'book' | 'candles' | 'funding';
  exchange: string;
  symbol: string;
  timeframe?: string;
  limit?: number;
};

export interface StrategySpec {
  id: string;
  deskId: string;
  name: string;
  description: string;
  inputs: InputSpec[];
  accounts: string[];
  everySeconds: number;
  params: Record<string, unknown>;
  code: string;
  version: number;
}

export interface StrategyView extends StrategySpec {
  status: 'stopped' | 'running' | 'error';
  error?: string;
  startedAt?: number;
  ticks: number;
  lastTick?: number;
  metrics: Record<string, number | string>;
  log: { time: number; text: string }[];
  orders: number;
  backtest?: BacktestResult;
  replay?: ReplayResult;
  stress?: StressResult;
}

export interface BacktestStats {
  returnPct: number;
  holdPct: number;
  maxDrawdownPct: number;
  sharpe: number;
  trades: number;
  winRatePct: number;
  profitFactor: number;
  feesUsd: number;
}

export interface BacktestResult {
  from: number;
  to: number;
  bars: number;
  timeframe: string;
  full: BacktestStats;
  /** The last 30% of the period, reported alone so a curve fit is visible. */
  outOfSample: BacktestStats;
  equity: [number, number][];
  warnings: string[];
  version: number;
  /** Different versions tested on this market in this workspace, this one included. */
  tries: number;
}

export interface StressCheck { name: string; /** Undefined when it could not be judged. */ ok?: boolean; text: string }

/** Whether a backtest was more than luck. */
export interface StressResult {
  version: number;
  time: number;
  from: number;
  to: number;
  verdict: 'holds' | 'weak' | 'luck' | 'unclear' | 'lost';
  headline: string;
  /** How often the best of this many tries looks this good without any skill. */
  luckPct?: number;
  tries: number;
  checks: StressCheck[];
  notes: string[];
}

/** A backtest on recorded order books. Money is in dollars. */
export interface ReplayResult {
  version: number;
  /** Ran on held-back data that no earlier backtest had seen. */
  final: boolean;
  /** Backtests on these markets since the last final test, this one included. */
  tries: number;
  heldBackFrom: number;
  markets: string[];
  from: number;
  to: number;
  ticks: number;
  skippedPct: number;
  delayMs: number;
  startUsd: number;
  endUsd: number;
  profitUsd: number;
  returnPct: number;
  /** What the starting balances would have made if left alone. */
  holdUsd: number;
  maxDrawdownPct: number;
  feesUsd: number;
  fundingUsd: number;
  orders: { sent: number; filled: number; partlyFilled: number; rejected: number; canceled: number; open: number };
  rejections: Record<string, number>;
  takerUsd: number;
  makerUsd: number;
  /** How much worse taker orders filled than the middle price when the strategy decided. */
  slippageBps: number;
  balances: Record<string, Record<string, number>>;
  metrics: Record<string, { min: number; avg: number; max: number; last: number }>;
  log: string[];
  equity: [number, number][];
  warnings: string[];
}

export type WatchCondition =
  | { kind: 'price'; exchange: string; symbol: string; op: 'above' | 'below'; value: number }
  | { kind: 'move'; exchange: string; symbol: string; pct: number; minutes: number }
  /** The price goes through something drawn on the chart. Sloped lines move with time. */
  | { kind: 'drawing'; exchange: string; symbol: string; drawing: string; direction: 'up' | 'down' | 'any' }
  | { kind: 'every'; minutes: number }
  | { kind: 'daily'; time: string }
  | { kind: 'news'; keywords: string[] }
  | { kind: 'mcp'; server: string; event: string; arguments?: Record<string, unknown> };

export interface Watch {
  id: string;
  deskId: string;
  name: string;
  condition: WatchCondition;
  /** notify: tell the user, no AI involved. wake: start an AI turn with `prompt`. */
  action: 'notify' | 'wake';
  prompt?: string;
  once?: boolean;
  cooldownMinutes?: number;
  lastFired?: number;
  error?: string;
}

export type HookEvent = 'before_order' | 'order_placed' | 'order_filled' | 'order_canceled' | 'order_rejected' | 'position_opened' | 'position_changed' | 'position_closed' | 'big_move' | 'alert' | 'strategy_stopped' | 'app_started' | 'day_ended' | 'clock';

/** Code the AI wrote for the user, that runs when something happens. */
export interface HookSpec {
  id: string;
  deskId: string;
  name: string;
  description: string;
  events: HookEvent[];
  everyMinutes?: number;
  code: string;
  /** Where it may send data, and which connector tools it may call, as "server/tool". */
  hosts: string[];
  mcp: string[];
  /** May send orders that close or protect something. */
  closes?: boolean;
  /** Written in a chat that had read outside text. */
  outside?: boolean;
}

export interface HookView extends HookSpec {
  on: boolean;
  version: number;
  runs: number;
  last?: number;
  error?: string;
  log: { time: number; text: string }[];
}

export interface WidgetSpec {
  id: string;
  kind: string;
  title?: string;
  props: Record<string, any>;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PanelSpec {
  id: string;
  title: string;
  html: string;
  version: number;
  /** The websites it needs. It reaches those that the user allows. */
  sites?: string[];
}

/** What custom panels may reach on the internet: nothing, the sites on the list, or everything. */
export interface PanelAccess {
  mode: 'off' | 'sites' | 'all';
  sites: string[];
}

export type DeskState = 'idle' | 'working' | 'blocked' | 'watching';

export interface ChatItem {
  id: string;
  time: number;
  role: 'user' | 'assistant' | 'tool' | 'event' | 'error';
  text: string;
  /** Names of the files the user sent with it. */
  files?: string[];
  tool?: { name: string; label: string; status: 'running' | 'ok' | 'error'; detail?: string };
}

export interface Desk {
  id: string;
  name: string;
  state: DeskState;
  widgets: WidgetSpec[];
  chat: ChatItem[];
  /** By "exchange|symbol", so they survive a new layout. */
  drawings?: Record<string, Drawing[]>;
  usage: { input: number; output: number; cached: number };
}

export interface Approval {
  id: string;
  deskId?: string;
  kind: 'order' | 'strategy' | 'tool' | 'site';
  title: string;
  lines: { label: string; value: string }[];
  code?: string;
  why?: string;
  expires: number;
}

export interface Notice {
  id: string;
  time: number;
  level: 'info' | 'warn' | 'critical';
  title: string;
  text: string;
  deskId?: string;
}

export interface NewsItem {
  id: string;
  time: number;
  source: string;
  title: string;
  url: string;
  summary: string;
}

export type ProviderKind = 'anthropic' | 'openai' | 'chatgpt';

/** Who signed in with ChatGPT. The tokens are with the other secrets. */
export interface ChatGPTAccount { clientId: string; sub: string; email?: string }

export interface ProviderConfig {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl?: string;
  model: string;
  effort?: 'low' | 'medium' | 'high';
  /** Tokens of history before the conversation is summarised. */
  contextLimit?: number;
}

export interface McpServerConfig {
  id: string;
  name: string;
  command?: string;
  args?: string[];
  url?: string;
}

export interface McpView extends McpServerConfig {
  status: 'connecting' | 'ready' | 'error';
  error?: string;
  tools: number;
  events: string[];
}

/** The password is with the other secrets. */
export interface ProxyConfig { id: string; name: string; url: string; user?: string }

export interface TelegramSettings {
  /** The bot's user name. Its token is a secret and lives in the vault. */
  bot: string;
  /** The one Telegram account that may answer. Missing until the user has pressed Start with the right code. */
  user?: number;
  name?: string;
  alerts: boolean;
  approvals: boolean;
}

export interface TelegramView {
  status: 'off' | 'pairing' | 'ready' | 'problem';
  code?: string;
  error?: string;
}

/** Saved with the settings. No answer yet means nothing is sent. */
export interface UsageSettings { allowed: boolean; id?: string; counted?: boolean; last?: string }

export type MemoryKind = 'you' | 'lessons';
export interface MemoryView {
  you: string;
  lessons: string;
  limits: Record<MemoryKind, number>;
  /** Written after reading outside text, so the user has to say yes before every chat gets it. */
  unsure: { kind: MemoryKind; text: string }[];
}

/** How often the AI looks in by itself, and between which local times. 0 minutes is never. */
export interface Heartbeat { minutes: number; from: string; to: string }

/** The app watches open orders and positions by itself, and wakes the AI on fills and on moves of this many percent. */
export interface Guard { on: boolean; pct: number }

export interface Settings {
  accounts: AccountConfig[];
  providers: ProviderConfig[];
  activeProvider?: string;
  mcp: McpServerConfig[];
  maxWakesPerHour: number;
  heartbeat?: Heartbeat;
  guard?: Guard;
  /** The theme in use, unless it is plain dark or light. It comes from the files in Custom, and is not saved here. */
  look?: Look;
  panelAccess?: PanelAccess;
  /** Disk space recordings may use. */
  recordingLimitGb?: number;
  halted?: { time: number; reason: string; by: string };
  /** Start the strategies that were running again when the app opens. Off unless the user turns it on. */
  resumeStrategies?: boolean;
  /** Keep the computer from going to sleep while the app is open. On unless the user turns it off, so only false means off. */
  keepAwake?: boolean;
  telegram?: TelegramSettings;
  /** Tools that are not marked read-only, but that the user lets a feed window call again and again. */
  feeds?: string[];
  usage?: UsageSettings;
  proxies?: ProxyConfig[];
  /** For market data, and for accounts without a choice of their own. */
  exchangeProxy?: string;
  /** For the AI, news, connectors, Telegram, updates and counts. */
  otherProxy?: string;
  chatgpt?: { host: string; account?: ChatGPTAccount; signedIn: boolean };
}

export interface Snapshot {
  settings: Settings;
  desks: Desk[];
  accounts: AccountView[];
  strategies: StrategyView[];
  watches: Watch[];
  approvals: Approval[];
  notices: Notice[];
  orders: OrderRecord[];
  news: NewsItem[];
  mcp: McpView[];
  telegram: TelegramView;
  panels: PanelSpec[];
  recordings: { markets: RecordingView[]; usedBytes: number };
  playbooks: { name: string; summary: string; own: boolean }[];
  memory: MemoryView;
  hooks: HookView[];
  /** Themes, layouts and shortcuts, from the files that change the app. */
  custom?: CustomView;
  /** The AI asks the user to look at the limits of an account. */
  limitsAsk?: LimitsAsk | null;
  equity: [number, number][];
  /** This build can count usage, so the user may be asked. */
  countsUsage: boolean;
}

/** Secrets never enter Settings. The vault maps "account:<id>", "provider:<id>", "proxy:<id>" and so on to these. */
export type Secrets = Record<string, Record<string, string>>;
