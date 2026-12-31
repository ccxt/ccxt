import type { Look } from './look';
import type { Limits, PanelSpec, WidgetSpec } from './types';

/** What the user, or an agent of theirs, can change about the app itself. All of it is data, never code or CSS, so it cannot hide or move what keeps them safe. */

/** Things that can stand in the sidebar or the top bar. */
export const ITEMS = ['workspaces', 'totals', 'decisions', 'alerts', 'update', 'journal', 'settings', 'halt', 'chat', 'logo', 'space'] as const;
export type Item = (typeof ITEMS)[number];
/** These are put back in the top bar when a layout leaves them out. */
export const NEEDED: Item[] = ['workspaces', 'decisions', 'settings', 'halt'];
/** Windows that also work in a narrow column, whichever workspace is open. */
export const SIDE_WIDGETS = ['book', 'watchlist', 'arbitrage', 'funding', 'portfolio', 'orders', 'equity', 'strategy', 'metric', 'news', 'prediction', 'watches', 'note', 'panel'] as const;
export interface SideWidget { widget: (typeof SIDE_WIDGETS)[number]; title?: string; props?: Record<string, any>; height?: number }

export interface Layout {
  name: string;
  sidebar: { show: boolean; side: 'left' | 'right'; width: number; items: (Item | SideWidget)[] };
  top: { items: Item[] };
  chat: { side: 'left' | 'right' | 'bottom'; size: number };
}
export const MAIN: Layout = {
  name: 'Main',
  sidebar: { show: true, side: 'left', width: 208, items: ['workspaces', 'space', 'logo'] },
  top: { items: ['totals', 'space', 'decisions', 'alerts', 'update', 'journal', 'settings', 'halt'] },
  chat: { side: 'right', size: 372 },
};

/** The top bar as it is shown: whatever the user needs at hand and has nowhere else is added. */
export function topItems(layout: Layout, sidebar: boolean): Item[] {
  const there = new Set<unknown>([...layout.top.items, ...(sidebar ? layout.sidebar.items : [])]);
  const missing = NEEDED.filter((i) => !there.has(i));
  return [...missing.filter((i) => i === 'workspaces'), ...layout.top.items, ...missing.filter((i) => i !== 'workspaces')];
}

/** What a shortcut can do, with its first key. None of them can approve an order or resume trading. */
export const ACTIONS = {
  'new-workspace': ['Add a workspace', 'mod+n'],
  'next-workspace': ['Next workspace', 'mod+]'],
  'previous-workspace': ['Previous workspace', 'mod+['],
  ...(Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`workspace-${i + 1}`, [`Workspace ${i + 1}`, `mod+${i + 1}`]])) as Record<`workspace-${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`, [string, string]>),
  write: ['Write to the AI', 'mod+l'],
  sidebar: ['Show or hide the sidebar', 'mod+b'],
  chat: ['Show or hide the chat', 'mod+j'],
  journal: ['Open the journal', 'mod+shift+j'],
  settings: ['Open Settings', 'mod+,'],
  'next-theme': ['Next theme', 'mod+shift+t'],
  'next-layout': ['Next layout', 'mod+shift+l'],
  halt: ['Halt trading', ''],
} satisfies Record<string, [string, string]>;
export type Action = keyof typeof ACTIONS;
export type Keys = Record<Action, string>;
export const KEYS = Object.fromEntries(Object.entries(ACTIONS).map(([k, [, key]]) => [k, key])) as Keys;

const MODS = ['mod', 'ctrl', 'alt', 'shift'];
const TAKEN = new Set(['mod+a', 'mod+c', 'mod+v', 'mod+x', 'mod+z', 'mod+shift+z', 'mod+y', 'mod+q', 'mod+w', 'mod+m', 'mod+h', 'mod+r', 'mod+shift+r', 'mod+0', 'mod+=', 'mod+-']);
/** Brings a shortcut into one spelling, or says what is wrong with it. Empty is off. */
export function readKey(text: string): string {
  if (!text.trim()) return '';
  const parts = text.toLowerCase().replace(/\s+/g, '').split('+').map((p) => ({ cmd: 'mod', command: 'mod', meta: 'mod', control: 'ctrl', option: 'alt' })[p] ?? p);
  const key = parts.pop()!;
  const mods = MODS.filter((m) => parts.includes(m));
  if (!/^([a-z0-9]|f([1-9]|1[0-2])|[\[\],./;'`\\=-]|enter|space|tab|up|down|left|right)$/.test(key) || parts.length !== mods.length) throw new Error(`"${text}" is not a shortcut. Write it like mod+shift+k`);
  if (!/^f\d/.test(key) && !mods.some((m) => m !== 'shift')) throw new Error(`"${text}" needs mod, ctrl or alt, or it would fire while you type`);
  const all = [...mods, key].join('+');
  if (TAKEN.has(all)) throw new Error(`"${text}" already belongs to the system`);
  return all;
}

const CODES: Record<string, string> = { BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Equal: '=', Minus: '-', Enter: 'enter', Space: 'space', Tab: 'tab', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
interface Press { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }
/** The same spelling for a key that was pressed. Letters go by what the keyboard types, so that other layouts work too. */
export function pressed(e: Press, mac: boolean): string {
  const key = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^F\d+$/.test(e.key) ? e.key.toLowerCase() : /^(Digit|Key)(.)$/.exec(e.code)?.[2].toLowerCase() ?? CODES[e.code] ?? '';
  return [(mac ? e.metaKey : e.ctrlKey) && 'mod', mac && e.ctrlKey && 'ctrl', e.altKey && 'alt', e.shiftKey && 'shift', key].filter(Boolean).join('+');
}
export const sayKey = (key: string, mac: boolean) => key.split('+').map((p) => ({ mod: mac ? '⌘' : 'Ctrl', ctrl: 'Ctrl', alt: mac ? '⌥' : 'Alt', shift: mac ? '⇧' : 'Shift' })[p] ?? p.toUpperCase()).join(mac ? ' ' : '+');

export const PLAIN = ['dark', 'light', 'system'] as const;
export type Plain = (typeof PLAIN)[number];

/** What the window needs to know about the files. Themes and layouts go by the name of their file. */
export interface CustomView {
  dir: string;
  theme: string;
  layout: string;
  themes: { id: string; look: Look }[];
  layouts: { id: string; layout: Layout }[];
  keys: Keys;
  problems: { file: string; text: string }[];
}

/** One file that holds a look, a layout, a workspace or all of them, to give to someone else. */
export interface Shared {
  ccxtApp: 1;
  name: string;
  theme?: Look;
  layout?: Layout;
  keys?: Partial<Keys>;
  workspace?: { name: string; widgets: Omit<WidgetSpec, 'id'>[] };
  panels?: Pick<PanelSpec, 'id' | 'title' | 'html' | 'sites'>[];
}

/** The AI asks the user to look at the limits of an account. Only the user can change one, in the window that this opens. */
export interface LimitsAsk {
  id: string;
  deskId: string;
  account: string;
  limit?: keyof typeof LIMIT_NAMES;
  needed?: string;
  reason: string;
  outside: boolean;
}
export const LIMIT_NAMES: Record<Exclude<keyof Limits, 'lossCount'>, string> = { mode: 'Orders from the AI and its strategies', maxOrderUsd: 'Largest order, $', maxDailyUsd: 'Traded per day, $', maxDailyLossUsd: 'Stop after losing, $', totalLossUsd: 'Close everything after losing, $', maxOrdersPerMinute: 'Orders a minute', maxLeverage: 'Largest leverage', allowedSymbols: 'Only these markets' };
