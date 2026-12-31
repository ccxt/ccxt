import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { siteOf } from '../shared/access';
import { ACTIONS, ITEMS, KEYS, MAIN, PLAIN, readKey, SIDE_WIDGETS, type CustomView, type Keys, type Layout } from '../shared/custom';
import { COLORS, lookProblems, type Look } from '../shared/look';
import type { PanelSpec, WidgetSpec } from '../shared/types';

export const WIDGET_KINDS = ['chart', 'book', 'watchlist', 'arbitrage', 'funding', 'portfolio', 'orders', 'equity', 'strategy', 'metric', 'news', 'ticket', 'prediction', 'watches', 'note', 'compare', 'feed', 'recordings', 'journal', 'panel'] as const;
const name = z.string().trim().min(1).max(60);
export const LookSchema = z.strictObject({
  name: name.max(40), dark: z.boolean(), font: z.enum(['standard', 'pixel', 'mono']), corners: z.enum(['round', 'square']), surface: z.enum(['flat', 'blocks', 'scanlines']),
  colors: z.strictObject(Object.fromEntries(COLORS.map((c) => [c, z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must look like #1a2b3c')])) as Record<(typeof COLORS)[number], z.ZodString>).describe('back: window, rail and inputs. bg: widgets and chat. raised: buttons. onAccent: text on accent'),
});
const props = z.record(z.string(), z.any());
const once = (items: unknown[]) => new Set(items.filter((i) => typeof i === 'string' && i !== 'space')).size === items.filter((i) => typeof i === 'string' && i !== 'space').length;
export const LayoutSchema = z.strictObject({
  name,
  sidebar: z.strictObject({
    show: z.boolean().default(true), side: z.enum(['left', 'right']).default('left'), width: z.number().int().min(150).max(460).default(208),
    items: z.array(z.union([z.enum(ITEMS), z.strictObject({ widget: z.enum(SIDE_WIDGETS), title: name.optional(), props: props.optional(), height: z.number().int().min(60).max(900).optional() })], { error: `each item is one of ${ITEMS.join(', ')}, or { "widget": one of ${SIDE_WIDGETS.join(', ')}, "title", "props", "height" }` })).max(20).refine(once, 'has an item twice').default(MAIN.sidebar.items),
  }).default(MAIN.sidebar),
  top: z.strictObject({ items: z.array(z.enum(ITEMS)).max(20).refine(once, 'has an item twice') }).default(MAIN.top),
  chat: z.strictObject({ side: z.enum(['left', 'right', 'bottom']).default('right'), size: z.number().int().min(200).max(720).default(372) }).default(MAIN.chat),
});
const KeysSchema = z.strictObject(Object.fromEntries(Object.keys(ACTIONS).map((a) => [a, z.string().optional()])) as Record<keyof Keys, z.ZodOptional<z.ZodString>>);
const SettingsSchema = z.strictObject({ theme: z.string().default('dark'), layout: z.string().default('main') });
export const WorkspaceSchema = z.strictObject({
  name,
  widgets: z.array(z.strictObject({
    id: z.string().max(60).optional(), kind: z.enum(WIDGET_KINDS), title: z.string().max(80).optional(), props: props.default({}),
    x: z.number().int().min(0).max(11), y: z.number().int().min(0).max(2000), w: z.number().int().min(2).max(12), h: z.number().int().min(2).max(60),
  }).refine((w) => w.x + w.w <= 12, 'x and w together must not pass 12')).max(40),
});
export type WorkspaceFile = { name: string; widgets: (Omit<WidgetSpec, 'id'> & { id?: string })[] };

/** Says what is wrong in the words of the file: where, and what was expected. */
export function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  throw new Error(r.error.issues.slice(0, 5).map((i) => `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`).join('; '));
}
export function readLook(value: unknown): Look {
  const look = check(LookSchema, value) as Look;
  const problems = lookProblems(look);
  if (problems.length) throw new Error(`Not readable enough: ${problems.join('; ')}`);
  return look;
}
export const readLayout = (value: unknown) => check(LayoutSchema, value) as Layout;
export function readKeys(value: unknown): Partial<Keys> {
  const keys = Object.fromEntries(Object.entries(check(KeysSchema, value)).map(([a, k]) => [a, readKey(k ?? '')])) as Partial<Keys>;
  const all = Object.entries({ ...KEYS, ...keys }).filter(([, k]) => k);
  for (const [a, k] of all) for (const [b, other] of all) if (a < b && k === other) throw new Error(`"${k}" is used for both ${a} and ${b}. Give one of them another key, or "" for none`);
  return keys;
}

const HEAD = /^\s*<!--\s*(title|sites)\s*:\s*(.*?)\s*-->[ \t]*\r?\n?/;
export function readPanel(text: string): Pick<PanelSpec, 'title' | 'html' | 'sites'> {
  let html = text;
  const found: Record<string, string> = {};
  for (let m = HEAD.exec(html); m; m = HEAD.exec(html)) {
    found[m[1]] = m[2];
    html = html.slice(m[0].length);
  }
  if (html.length > 200_000) throw new Error('is longer than 200,000 characters');
  const sites = (found.sites ?? '').split(/[\s,]+/).filter(Boolean).map(siteOf);
  return { title: (found.title || 'Panel').slice(0, 60), html, sites: sites.length ? sites : undefined };
}
const clean = (s: string) => s.replace(/--+|[<>\r\n]/g, ' ').trim();
const writePanel = (p: Pick<PanelSpec, 'title' | 'html' | 'sites'>) => `<!-- title: ${clean(p.title)} -->\n${p.sites?.length ? `<!-- sites: ${p.sites.join(', ')} -->\n` : ''}${p.html}`;

/** A name that is safe as a file and as the address of a panel. */
export const slug = (text: string, fallback: string) => {
  const s = text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return /^[a-z]/.test(s) ? s : s ? `${fallback}-${s}` : fallback;
};

const FOLDERS = { themes: '.json', layouts: '.json', panels: '.html', workspaces: '.json' } as const;
type Folder = keyof typeof FOLDERS;
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

export interface CustomHost {
  /** Something the window shows has changed. */
  changed(): void;
  panels(all: PanelSpec[]): void;
  /** A workspace file was written by someone else. Without an id it is a new workspace. Returns its id. */
  workspace(id: string | undefined, file: WorkspaceFile): string;
  notice(title: string, text: string): void;
}

/**
 * The folder where the look of the app lives as plain files, for people and their agents. The app reads a file again
 * within a second or two after it changes, and writes one only if nobody else changed it since. A file that cannot be
 * used is left alone and explained in PROBLEMS.txt, and the app keeps the last version that worked.
 */
export class Custom {
  readonly themes = new Map<string, Look>();
  readonly layouts = new Map<string, Layout>();
  readonly panels = new Map<string, PanelSpec>();
  private keys: Keys = { ...KEYS };
  private chosen = { theme: 'dark', layout: 'main' };
  /** Where leaving a theme leads back to. */
  plain = 'dark';
  private problems = new Map<string, string>();
  /** What each file looked like when it was last read or written. */
  private seen = new Map<string, { stamp: string; text: string }>();
  /** Workspace id to file, and the state in which both agreed. */
  private desks: Record<string, { file: string; same: string }>;
  private timer: NodeJS.Timeout;
  /** The folder did not exist before. */
  readonly fresh: boolean;

  constructor(readonly dir: string, private host: CustomHost, guide: string, private map: { read(): Record<string, { file: string; same: string }>; write(v: unknown): void }, oldPanels: PanelSpec[] = []) {
    this.fresh = !fs.existsSync(dir);
    const had = Object.fromEntries(Object.keys(FOLDERS).map((f) => [f, fs.existsSync(path.join(dir, f))]));
    for (const f of [...Object.keys(FOLDERS), 'shared']) fs.mkdirSync(path.join(dir, f), { recursive: true });
    this.desks = map.read();
    if (this.text('AGENTS.md') !== guide) this.put('AGENTS.md', guide);
    if (!had.themes) for (const [id, look] of Object.entries(THEMES)) this.put(`themes/${id}.json`, json(look));
    if (!had.layouts) for (const [id, layout] of Object.entries(LAYOUTS)) this.put(`layouts/${id}.json`, json(layout));
    for (const p of oldPanels) if (this.text(`panels/${p.id}.html`) === undefined) this.put(`panels/${p.id}.html`, writePanel(p));
    if (this.text('settings.json') === undefined) this.put('settings.json', json(this.chosen));
    if (this.text('keys.json') === undefined) this.put('keys.json', json(KEYS));
    this.seen.clear(); // so that the first look reads everything
    this.timer = setInterval(() => this.scan(), 1000);
  }

  private file = (name: string) => path.join(this.dir, name);
  private text(name: string) {
    try {
      return fs.readFileSync(this.file(name), 'utf8');
    } catch {
      return undefined;
    }
  }
  private stamp(name: string) {
    try {
      const s = fs.statSync(this.file(name));
      return { stamp: `${s.mtimeMs} ${s.size} ${s.ino}`, age: Date.now() - s.mtimeMs, size: s.size };
    } catch {
      return undefined;
    }
  }
  private put(name: string, text: string) {
    const temp = this.file(`.${path.basename(name)}.${process.pid}.tmp`);
    fs.writeFileSync(temp, text);
    fs.renameSync(temp, this.file(name));
    this.seen.set(name, { stamp: this.stamp(name)?.stamp ?? '', text });
  }

  view(): CustomView {
    const sorted = <T>(m: Map<string, T>) => [...m].sort(([a], [b]) => a.localeCompare(b));
    return {
      dir: this.dir, ...this.chosen, keys: this.keys,
      themes: sorted(this.themes).map(([id, look]) => ({ id, look })), layouts: sorted(this.layouts).map(([id, layout]) => ({ id, layout })),
      problems: [...this.problems].map(([file, text]) => ({ file, text })),
    };
  }
  get look() {
    return this.themes.get(this.chosen.theme);
  }
  get layout() {
    return this.layouts.get(this.chosen.layout) ?? MAIN;
  }

  /** Reads what changed since the last time. */
  scan() {
    const names = (Object.keys(FOLDERS) as Folder[]).flatMap((folder) => {
      try {
        return fs.readdirSync(this.file(folder)).filter((f) => f.endsWith(FOLDERS[folder]) && !f.startsWith('.')).sort().slice(0, 300).map((f) => `${folder}/${f}`);
      } catch {
        return [];
      }
    });
    // Themes, layouts and panels first, because the settings and the workspaces name them.
    const all = [...names, 'keys.json', 'settings.json'].sort((a, b) => Number(a.startsWith('workspaces/')) - Number(b.startsWith('workspaces/')));
    const before = JSON.stringify(this.view());
    const panels = JSON.stringify([...this.panels.values()].map((p) => [p.id, p.version]));
    for (const name of all) {
      const now = this.stamp(name);
      const old = this.seen.get(name);
      if (!now || now.stamp === old?.stamp) continue;
      if (this.ready && now.age >= 0 && now.age < 250) continue; // still being written
      const text = now.size > 1_000_000 ? '' : (this.text(name) ?? '');
      this.seen.set(name, { stamp: now.stamp, text });
      if (old?.text === text) continue;
      try {
        if (now.size > 1_000_000) throw new Error('is larger than 1 MB');
        this.use(name, text);
        this.problems.delete(name);
      } catch (e: any) {
        this.problems.set(name, String(e.message).slice(0, 600));
      }
    }
    for (const name of [...this.seen.keys()]) if (!all.includes(name) || !this.stamp(name)) this.gone(name);
    this.ready = true;
    const { theme, layout } = this.chosen;
    if ((PLAIN as readonly string[]).includes(theme)) this.plain = theme;
    const missing = [!(PLAIN as readonly string[]).includes(theme) && !this.themes.has(theme) && `There is no theme "${theme}". Choose dark, light, system or a file in themes`, layout !== 'main' && !this.layouts.has(layout) && `There is no layout "${layout}". Choose a file in layouts`].filter(Boolean).join('. ');
    if (missing) this.problems.set('settings.json', missing);
    else if (this.problems.get('settings.json')?.startsWith('There is no ')) this.problems.delete('settings.json');
    if (JSON.stringify([...this.panels.values()].map((p) => [p.id, p.version])) !== panels) this.host.panels([...this.panels.values()]);
    if (JSON.stringify(this.view()) !== before) this.changed();
  }

  private told = new Set<string>();
  private ready = false;
  private changed() {
    const list = [...this.problems].map(([file, text]) => `${file}: ${text}`);
    if (list.length) {
      const text = `The app could not use these files and keeps the last version that worked:\n\n${list.join('\n')}\n`;
      if (this.text('PROBLEMS.txt') !== text) fs.writeFileSync(this.file('PROBLEMS.txt'), text);
    } else fs.rmSync(this.file('PROBLEMS.txt'), { force: true });
    const fresh = list.filter((l) => !this.told.has(l));
    this.told = new Set(list);
    if (fresh.length) this.host.notice('A file that changes the app was not used', fresh.join('\n').slice(0, 500));
    this.host.changed();
  }

  /** Takes over the text of one file. Throws, and changes nothing, when it is not right. */
  private use(name: string, text: string) {
    const at = name.indexOf('/');
    const folder = at < 0 ? '' : name.slice(0, at);
    const id = path.basename(name).replace(/\.\w+$/, '');
    if (folder === 'panels') {
      if (!/^[a-z][a-z0-9_-]{0,60}$/.test(id)) throw new Error('needs a name of lowercase letters, digits and dashes that starts with a letter');
      const next = readPanel(text);
      this.panels.set(id, { id, ...next, version: (this.panels.get(id)?.version ?? 0) + 1 });
      return;
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch (e: any) {
      throw new Error(`is not valid JSON. ${e.message}`);
    }
    if (folder === 'themes') {
      if ((PLAIN as readonly string[]).includes(id)) throw new Error(`"${id}" is a built-in theme. Give the file another name`);
      this.themes.set(id, readLook(value));
    } else if (folder === 'layouts') this.layouts.set(id, readLayout(value));
    else if (name === 'keys.json') this.keys = { ...KEYS, ...readKeys(value) };
    else if (name === 'settings.json') this.chosen = check(SettingsSchema, value) as { theme: string; layout: string };
    else if (folder === 'workspaces') {
      const file = check(WorkspaceSchema, value) as WorkspaceFile;
      const known = Object.entries(this.desks).find(([, d]) => d.file === name)?.[0];
      const desk = this.host.workspace(known, file);
      this.desks[desk] = { file: name, same: '' }; // filled in when the app has taken it over
      this.map.write(this.desks);
    }
  }

  private gone(name: string) {
    this.seen.delete(name);
    this.problems.delete(name);
    const id = path.basename(name).replace(/\.\w+$/, '');
    if (name.startsWith('themes/')) this.themes.delete(id);
    if (name.startsWith('layouts/')) this.layouts.delete(id);
    if (name.startsWith('panels/')) this.panels.delete(id);
    if (name === 'keys.json') this.keys = { ...KEYS };
    if (name.startsWith('workspaces/')) {
      // The workspace itself holds chats and strategies, so it stays, and its file comes back.
      const desk = Object.values(this.desks).find((d) => d.file === name);
      if (desk) desk.same = '';
      this.host.changed();
    }
  }

  /** Writes down where the windows stand, for every workspace that has any. */
  sync(all: { id: string; name: string; widgets: WidgetSpec[] }[]) {
    let mapped = false;
    for (const d of all) {
      const now = json({ name: d.name, widgets: d.widgets.map(({ id, kind, title, props: { focus, ...rest }, x, y, w, h }) => ({ id, kind, title, props: rest, x, y, w, h })) });
      const at = this.desks[d.id];
      if ((at?.same === now && this.seen.has(at.file)) || (!at && !d.widgets.length)) continue;
      const file = at?.file ?? this.free('workspaces', d.name);
      const disk = this.stamp(file);
      const seen = this.seen.get(file);
      // Someone is changing it right now, or it has a mistake that they still have to mend.
      if ((disk && disk.stamp !== seen?.stamp) || this.problems.has(file)) continue;
      // A file that was just read keeps the way it was written, unless the app changed something about it.
      if (!(disk && at && at.same === '')) this.put(file, now);
      this.desks[d.id] = { file, same: now };
      mapped = true;
    }
    if (mapped) this.map.write(this.desks);
  }
  closed(id: string) {
    const at = this.desks[id];
    if (!at) return;
    delete this.desks[id];
    fs.rmSync(this.file(at.file), { force: true });
    this.seen.delete(at.file);
    this.problems.delete(at.file);
    this.map.write(this.desks);
  }

  private free(folder: Folder, title: string) {
    const base = slug(title, folder.slice(0, -1));
    for (let n = 1; ; n++) {
      const id = n === 1 ? base : `${base}-${n}`;
      const name = `${folder}/${id}${FOLDERS[folder]}`;
      if (!fs.existsSync(this.file(name)) && !Object.values(this.desks).some((d) => d.file === name) && !(PLAIN as readonly string[]).includes(id)) return name;
    }
  }

  savePanel({ id, title, html, sites }: { id?: string; title: string; html?: string; sites?: string[] }): PanelSpec {
    const old = id ? this.panels.get(id) : undefined;
    if (id && !old) throw new Error(`There is no panel "${id}" to change. Leave out the id to save a new one; the app gives it an id from its title.${this.panels.size ? ` The panels there are: ${[...this.panels.keys()].join(', ')}.` : ''}`);
    const code = html ?? old?.html;
    if (code === undefined) throw new Error('A new panel needs html');
    const name = old ? `panels/${old.id}.html` : this.free('panels', title);
    const text = writePanel({ title, html: code, sites: sites ?? old?.sites });
    this.use(name, text);
    this.put(name, text);
    this.problems.delete(name);
    this.host.panels([...this.panels.values()]);
    return this.panels.get(path.basename(name, '.html'))!;
  }

  /** Chooses a theme or a layout. */
  choose(change: { theme?: string; layout?: string }) {
    if (change.theme !== undefined && !(PLAIN as readonly string[]).includes(change.theme) && !this.themes.has(change.theme)) throw new Error(`There is no theme "${change.theme}"`);
    if (change.layout !== undefined && change.layout !== 'main' && !this.layouts.has(change.layout)) throw new Error(`There is no layout "${change.layout}"`);
    this.chosen = { ...this.chosen, ...change };
    if ((PLAIN as readonly string[]).includes(this.chosen.theme)) this.plain = this.chosen.theme;
    this.put('settings.json', json(this.chosen));
    this.problems.delete('settings.json');
    this.changed();
  }

  /** Adds a theme or a layout under a name that is free, or replaces the one with this id. Returns its id. */
  add(folder: 'themes' | 'layouts', value: Look | Layout, id?: string) {
    const name = id ? `${folder}/${id}.json` : this.free(folder, value.name);
    this.write(name, json(value));
    return path.basename(name, '.json');
  }

  saveKeys(change: Partial<Keys>) {
    this.write('keys.json', json({ ...this.keys, ...change }));
  }

  /** For the AI in the app: the same files, with the answer at once. */
  read(name?: string) {
    if (!name) return { folder: this.dir, using: this.chosen, files: [...this.seen.keys()].sort(), problems: this.view().problems };
    this.allowed(name, true);
    const text = this.text(name);
    if (text === undefined) throw new Error(`There is no ${name}`);
    return text;
  }
  write(name: string, text: string | null) {
    this.allowed(name, false);
    if (text === null) {
      if (!name.includes('/')) throw new Error(`${name} cannot be deleted`);
      if (this.text(name) === undefined) throw new Error(`There is no ${name}`);
      if (name === `themes/${this.chosen.theme}.json` || name === `layouts/${this.chosen.layout}.json`) throw new Error('It is in use. Choose another one in settings.json first');
      fs.rmSync(this.file(name));
      this.gone(name);
    } else {
      if (name === 'settings.json') {
        const next = check(SettingsSchema, JSON.parse(text)) as { theme: string; layout: string };
        return this.choose(next);
      }
      this.use(name, text);
      this.put(name, text);
      this.problems.delete(name);
    }
    this.changed();
  }
  private allowed(name: string, reading: boolean) {
    if (/^(settings|keys)\.json$/.test(name) || /^(themes|layouts)\/[a-z][a-z0-9_-]{0,60}\.json$/.test(name)) return;
    if (reading && (name === 'AGENTS.md' || /^(workspaces\/[\w-]+\.json|panels\/[\w-]+\.html)$/.test(name))) return;
    throw new Error(`"${name}" is not one of the files for this. There are settings.json, keys.json, themes/<name>.json and layouts/<name>.json, with lowercase names. Use layout_set for the windows of a workspace, and panel_save for panels`);
  }

  /** A file for someone else. Returns where it is. */
  saveShared(title: string, value: unknown) {
    const base = slug(title, 'shared');
    for (let n = 1; ; n++) {
      const name = `shared/${n === 1 ? base : `${base}-${n}`}.ccxt.json`;
      if (fs.existsSync(this.file(name))) continue;
      fs.writeFileSync(this.file(name), json(value));
      return name;
    }
  }

  close() {
    clearInterval(this.timer);
  }
}

const theme = (name: string, dark: boolean, font: Look['font'], corners: Look['corners'], surface: Look['surface'], colors: string): Look => ({ name, dark, font, corners, surface, colors: Object.fromEntries(colors.split(' ').map((c, i) => [COLORS[i], `#${c}`])) as Look['colors'] });
/** To start from. The order of colors is that of COLORS. */
export const THEMES: Record<string, Look> = {
  phosphor: theme('Phosphor', true, 'mono', 'square', 'scanlines', '030a06 06120b 0c2014 1b4a2e b9ffce 62b880 3dff88 03140a 3dff88 ff7a5c'),
  blocks: theme('Blocks', true, 'pixel', 'square', 'blocks', '2f2318 3a2c1f 6b5a45 1f1710 fff4dc d6bf98 7ec850 10200a 8fe05c ff8566'),
  newsprint: theme('Newsprint', false, 'standard', 'square', 'flat', 'ebe4d6 faf6ec f0e9da cfc4ae 211c14 665c4b 8a1f1f ffffff 1f6b45 a83224'),
  midnight: theme('Midnight', true, 'standard', 'round', 'flat', '0a0b1e 11132b 1c1f42 2d3163 e8e9ff 9a9fd1 9d8cff 0c0826 4fd6b0 ff7d92'),
  candy: theme('Candy', false, 'standard', 'round', 'flat', 'fbe4ee fff8fb ffeaf3 f3c4d8 3a1630 82536f b0186b ffffff 0b7a58 c42f2f'),
};
export const LAYOUTS: Record<string, Layout> = {
  main: MAIN,
  trader: {
    name: 'Trader',
    sidebar: { show: true, side: 'right', width: 300, items: [{ widget: 'portfolio', title: 'Accounts', height: 260 }, { widget: 'watchlist', title: 'Watchlist', props: { markets: ['BTC', 'ETH', 'SOL'].map((c) => ({ exchange: 'okx', symbol: `${c}/USDT` })) }, height: 170 }, { widget: 'orders', title: 'Orders' }] },
    top: { items: ['workspaces', 'space', 'totals', 'decisions', 'alerts', 'update', 'journal', 'settings', 'halt'] },
    chat: { side: 'bottom', size: 260 },
  },
  focus: {
    name: 'Focus',
    sidebar: { show: false, side: 'left', width: 208, items: ['workspaces', 'space', 'logo'] },
    top: { items: ['logo', 'workspaces', 'space', 'totals', 'decisions', 'update', 'chat', 'settings', 'halt'] },
    chat: { side: 'left', size: 420 },
  },
};
