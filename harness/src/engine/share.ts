import { covers } from '../shared/access';
import type { Keys, Layout, Shared, SideWidget } from '../shared/custom';
import type { PanelAccess, WidgetSpec } from '../shared/types';
import { check, readKeys, readLayout, readLook, readPanel, WorkspaceSchema, type Custom, type WorkspaceFile } from './custom';

/** Windows that mean the same on someone else's computer. The others show this user's strategies, notes or connectors. */
const PORTABLE = new Set(['chart', 'book', 'watchlist', 'arbitrage', 'funding', 'portfolio', 'orders', 'equity', 'news', 'ticket', 'prediction', 'watches', 'compare', 'recordings', 'journal', 'panel']);
/** The settings of a window that say nothing about the user. Account names are not on the list. */
const PROPS = new Set(['exchange', 'symbol', 'timeframe', 'indicators', 'style', 'scale', 'markets', 'symbols', 'exchanges', 'sizeUsd', 'query', 'outcomes', 'title', 'days', 'id']);
const strip = (kind: string, props: Record<string, any> = {}) => Object.fromEntries(Object.entries(props).filter(([k]) => PROPS.has(k) && (k !== 'id' || kind === 'panel')));

export type Parts = Partial<Record<'theme' | 'layout' | 'keys' | 'workspace', boolean>>;

/** Collects what the user chose into one file, without anything that is about them. Says what stayed out. */
export function share(custom: Custom, name: string, parts: Parts, desk?: { name: string; widgets: WidgetSpec[] }): { shared: Shared; left: string[] } {
  const left: string[] = [];
  const panels = new Set<string>();
  const fits = (kind: string, title: string | undefined, props?: Record<string, any>) => {
    const ok = PORTABLE.has(kind) && (kind !== 'panel' || custom.panels.has(props?.id));
    if (!ok) left.push(title || kind);
    else if (kind === 'panel') panels.add(props!.id);
    return ok;
  };
  const shared: Shared = { ccxtApp: 1, name };
  if (parts.theme && custom.look) shared.theme = custom.look;
  if (parts.layout) {
    const { sidebar, ...rest } = custom.layout;
    shared.layout = { ...rest, sidebar: { ...sidebar, items: sidebar.items.filter((i) => typeof i === 'string' || fits(i.widget, i.title, i.props)).map((i) => (typeof i === 'string' ? i : { ...i, props: strip(i.widget, i.props) })) } };
  }
  if (parts.keys) shared.keys = custom.view().keys;
  if (parts.workspace && desk) shared.workspace = { name: desk.name, widgets: desk.widgets.filter((w) => fits(w.kind, w.title, w.props)).map(({ kind, title, props, x, y, w, h }) => ({ kind, title, props: strip(kind, props), x, y, w, h })) };
  if (panels.size) shared.panels = [...panels].map((id) => { const { title, html, sites } = custom.panels.get(id)!; return { id, title, html, sites }; });
  if (!shared.theme && !shared.layout && !shared.keys && !shared.workspace) throw new Error('There is nothing to share yet. Choose at least one part, and a theme of your own rather than dark or light');
  return { shared, left };
}

/** Checks a file from someone else in the same way as the files on this computer. */
export function readShared(text: string): Shared {
  if (text.length > 3_000_000) throw new Error('This file is too large');
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('This is not a file that was shared from CCXT Harness');
  }
  if (raw?.ccxtApp !== 1) throw new Error('This is not a file that was shared from CCXT Harness, or it comes from a newer version');
  const part = <T>(what: string, value: unknown, read: (v: unknown) => T): T | undefined => {
    if (value === undefined) return undefined;
    try {
      return read(value);
    } catch (e: any) {
      throw new Error(`The ${what} in this file does not work here. ${e.message}`);
    }
  };
  const panels = part('panels', raw.panels, (all) => {
    if (!Array.isArray(all) || all.length > 30) throw new Error('Expected at most 30 panels');
    return all.map((p) => {
      if (typeof p?.id !== 'string' || typeof p.html !== 'string') throw new Error('A panel is incomplete');
      return { id: p.id, ...readPanel(`<!-- title: ${String(p.title).replace(/--+|[<>\r\n]/g, ' ')} -->\n<!-- sites: ${[p.sites ?? []].flat().join(' ')} -->\n${p.html}`) };
    });
  });
  return {
    ccxtApp: 1, name: String(raw.name ?? 'Shared').slice(0, 60), theme: part('theme', raw.theme, readLook), layout: part('layout', raw.layout, readLayout), keys: part('shortcuts', raw.keys, (v) => readKeys(v)),
    workspace: part('workspace', raw.workspace, (v) => {
      const { name, widgets } = check(WorkspaceSchema, v) as WorkspaceFile;
      return { name, widgets: widgets.filter((w) => PORTABLE.has(w.kind)).map(({ id, ...w }) => ({ ...w, props: strip(w.kind, w.props) })) };
    }),
    panels,
  };
}

/** What the user has to know before taking it over. */
export function describeShared(s: Shared, access: PanelAccess) {
  const sites = [...new Set((s.panels ?? []).flatMap((p) => p.sites ?? []))];
  return {
    name: s.name, theme: s.theme, layout: s.layout?.name, keys: s.keys && Object.keys(s.keys).length, workspace: s.workspace && { name: s.workspace.name, windows: s.workspace.widgets.length },
    panels: (s.panels ?? []).map((p) => ({ title: p.title, html: p.html, sites: p.sites ?? [] })), sites, newSites: access.mode === 'all' ? [] : sites.filter((x) => !access.sites.some((a) => covers(a, x))), access: access.mode,
  };
}

/** Everything gets a name of its own, so nothing of the user's is replaced, apart from shortcuts if they chose those. */
export function takeOver(custom: Custom, s: Shared, parts: Parts & { sites?: boolean }): { widgets?: Omit<WidgetSpec, 'id'>[]; name?: string; sites: string[] } {
  const used = new Set([...(parts.layout ? (s.layout?.sidebar.items ?? []) : []).flatMap((i) => (typeof i === 'object' && i.widget === 'panel' ? [i.props?.id] : [])), ...(parts.workspace ? (s.workspace?.widgets ?? []) : []).flatMap((w) => (w.kind === 'panel' ? [w.props.id] : []))]);
  const ids = new Map<string, string>();
  const sites = new Set<string>();
  // Without a yes for its websites a panel stays sealed, also when the user already allowed them for something else.
  for (const p of s.panels ?? []) if (used.has(p.id)) {
    ids.set(p.id, custom.savePanel({ title: p.title, html: p.html, sites: parts.sites ? p.sites : undefined }).id);
    if (parts.sites) p.sites?.forEach((x) => sites.add(x));
  }
  const point = (props: Record<string, any> = {}) => ({ ...props, id: ids.get(props.id) ?? props.id });
  if (parts.keys && s.keys) custom.saveKeys(s.keys as Partial<Keys>);
  const next: { theme?: string; layout?: string } = {};
  if (parts.theme && s.theme) next.theme = custom.add('themes', s.theme);
  if (parts.layout && s.layout) {
    const layout: Layout = { ...s.layout, sidebar: { ...s.layout.sidebar, items: s.layout.sidebar.items.map((i) => (typeof i === 'object' && i.widget === 'panel' ? ({ ...i, props: point(i.props) } as SideWidget) : i)) } };
    next.layout = custom.add('layouts', layout);
  }
  if (next.theme || next.layout) custom.choose(next);
  return { sites: [...sites], ...(parts.workspace && s.workspace && { name: s.workspace.name, widgets: s.workspace.widgets.map((w) => (w.kind === 'panel' ? { ...w, props: point(w.props) } : w)) }) };
}
