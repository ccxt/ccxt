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
  /** Empty means every market. Accepts "BTC/USDT", "ETH/*" or "*\/USDT". */
  allowedSymbols: string[];
}

export interface AccountConfig {
  id: string;
  name: string;
  exchange: string;
  env: AccountEnv;
  limits: Limits;
  paperStart?: Record<string, number>;
}

export interface OrderIntent {
  account: string;
  symbol: string;
  side: Side;
  type: 'market' | 'limit';
  amount: number;
  price?: number;
  reduceOnly?: boolean;
  postOnly?: boolean;
  reason?: string;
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
  error?: string;
  time: number;
  /** When the last fill was seen. A resting order can fill long after it was placed. */
  filledAt?: number;
}

export interface Position {
  symbol: string;
  amount: number;
  entry: number;
  mark: number;
  unrealizedUsd: number;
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
}

export type WatchCondition =
  | { kind: 'price'; exchange: string; symbol: string; op: 'above' | 'below'; value: number }
  | { kind: 'move'; exchange: string; symbol: string; pct: number; minutes: number }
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
}

/** Something the AI drew on a price chart. Times are ms. `price2` is the far edge of a zone or the second point of a trend line. */
export interface Drawing {
  kind: 'level' | 'zone' | 'trend' | 'note';
  price: number;
  price2?: number;
  time?: number;
  time2?: number;
  label?: string;
  tone?: 'up' | 'down' | 'accent' | 'muted';
}

export type DeskState = 'idle' | 'working' | 'blocked' | 'watching';

export interface ChatItem {
  id: string;
  time: number;
  role: 'user' | 'assistant' | 'tool' | 'event' | 'error';
  text: string;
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
  kind: 'order' | 'strategy' | 'tool';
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

export type ProviderKind = 'anthropic' | 'openai';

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

export interface Settings {
  accounts: AccountConfig[];
  providers: ProviderConfig[];
  activeProvider?: string;
  mcp: McpServerConfig[];
  maxWakesPerHour: number;
  look?: Look;
  halted?: { time: number; reason: string; by: string };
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
  panels: PanelSpec[];
  playbooks: { name: string; summary: string; own: boolean }[];
  equity: [number, number][];
}

/** Secrets never enter Settings. The vault maps "account:<id>" and "provider:<id>" to these. */
export type Secrets = Record<string, Record<string, string>>;
