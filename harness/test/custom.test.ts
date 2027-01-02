import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Engine } from '../src/engine/engine';
import { LAYOUTS, readKeys, readLayout, readLook, readPanel, THEMES } from '../src/engine/custom';
import { MAIN, pressed, readKey, topItems } from '../src/shared/custom';

const books = path.join(import.meta.dirname, '../playbooks');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'custom-'));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (what: () => unknown, ms = 6000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (what()) return; assert.fail(`waited for ${what}`); };
function start(dir = temp(), secrets: any = {}, limits: 'vault' | 'file' | 'locked' = 'vault') {
  const events: [string, any][] = [];
  const engine = new Engine(dir, secrets, books, (e, p) => events.push([e, p]), { limits });
  const at = (f: string) => path.join(dir, 'custom', f);
  return { dir, engine, events, at, rpc: engine.rpc as any, e: engine as any, snap: () => (engine.rpc as any).snapshot(), read: (f: string) => JSON.parse(fs.readFileSync(at(f), 'utf8')), put: (f: string, v: unknown) => fs.writeFileSync(at(f), typeof v === 'string' ? v : JSON.stringify(v)) };
}

test('what ships is valid, and the guide matches the app', () => {
  for (const t of Object.values(THEMES)) readLook(t);
  for (const l of Object.values(LAYOUTS)) assert.deepEqual(readLayout(l), l);
  const guide = fs.readFileSync(path.join(books, 'change-the-app.md'), 'utf8');
  const blocks = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
  assert.equal(blocks.length, 3);
  readLayout(blocks[1]);
  readLook(blocks[2]);
  assert.deepEqual(readPanel(/```html\n([\s\S]*?)```/.exec(guide)![1]).sites, ['youtube.com']);
});

test('shortcuts', () => {
  assert.equal(readKey('Cmd + Shift + K'), 'mod+shift+k');
  for (const bad of ['k', 'shift+k', 'mod+c', 'mod+shift+kk', 'mod+mod+k']) assert.throws(() => readKey(bad), Error, bad);
  assert.throws(() => readKeys({ journal: 'mod+n' }), /both/);
  assert.throws(() => readKeys({ approve: 'mod+u' }));
  const press = { key: 'k', code: 'KeyK', metaKey: true, ctrlKey: false, altKey: false, shiftKey: true };
  assert.equal(pressed(press, true), 'mod+shift+k');
  assert.equal(pressed({ ...press, metaKey: false, ctrlKey: true }, false), 'mod+shift+k');
  assert.equal(pressed({ ...press, key: '{', code: 'BracketLeft' }, true), 'mod+shift+[');
});

test('a layout cannot hide what keeps the user safe', () => {
  const bare = readLayout({ name: 'Bare', sidebar: { items: ['halt'] }, top: { items: [] } });
  assert.deepEqual(topItems(bare, true), ['workspaces', 'decisions', 'settings']);
  assert.deepEqual(topItems(bare, false), ['workspaces', 'decisions', 'settings', 'halt']);
  assert.deepEqual(topItems(MAIN, true), MAIN.top.items);
  assert.throws(() => readLayout({ name: 'x', css: 'body{}' }));
  assert.throws(() => readLayout({ name: 'x', sidebar: { items: [{ widget: 'ticket' }] } }));
});

test('files change the app while it runs, and mistakes are explained and harmless', async () => {
  const t = start();
  assert.ok(fs.existsSync(t.at('AGENTS.md')));
  t.put('themes/mine.json', { ...THEMES.midnight, name: 'Mine' });
  t.put('settings.json', { theme: 'mine', layout: 'trader' });
  await until(() => t.snap().settings.look?.name === 'Mine' && t.snap().custom.layout === 'trader');
  t.put('themes/mine.json', { ...THEMES.midnight, colors: { ...THEMES.midnight.colors, text: '#11132b' } });
  await until(() => t.snap().custom.problems.length === 1);
  assert.equal(t.snap().settings.look.name, 'Mine');
  assert.match(fs.readFileSync(t.at('PROBLEMS.txt'), 'utf8'), /themes\/mine.json: Not readable enough/);
  t.put('themes/mine.json', '{ "name": ');
  await until(() => /not valid JSON/.test(t.snap().custom.problems[0]?.text ?? ''));
  t.put('themes/mine.json', { ...THEMES.candy, name: 'Better' });
  await until(() => t.snap().settings.look?.name === 'Better');
  assert.ok(!fs.existsSync(t.at('PROBLEMS.txt')));
  assert.ok(!('look' in JSON.parse(fs.readFileSync(path.join(t.dir, 'settings.json'), 'utf8'))));
  fs.rmSync(t.at('themes/mine.json'));
  await until(() => /no theme "mine"/.test(t.snap().custom.problems[0]?.text ?? ''));
  t.rpc.chooseCustom({ theme: 'light' });
  assert.equal(t.snap().custom.problems.length, 0);
  t.engine.close();
});

test('a workspace and its file follow each other, and nobody overwrites the other', async () => {
  const t = start();
  const [desk] = t.snap().desks;
  t.rpc.renameDesk({ deskId: desk.id, name: 'Mornings!' });
  t.e.layout(desk.id, [{ kind: 'orders', props: {}, x: 0, y: 0, w: 6, h: 6 }], 'replace');
  await until(() => fs.existsSync(t.at('workspaces/mornings.json')));
  const file = t.read('workspaces/mornings.json');
  const { id } = file.widgets[0];
  const mine = JSON.stringify({ name: 'Mornings', widgets: [{ ...file.widgets[0], w: 12 }, { kind: 'news', x: 0, y: 6, w: 6, h: 6 }] });
  t.put('workspaces/mornings.json', mine);
  await until(() => t.snap().desks[0].widgets.length === 2);
  const { widgets, name } = t.snap().desks[0];
  assert.deepEqual([name, widgets[0].id, widgets[0].w], ['Mornings', id, 12]);
  await wait(1500);
  assert.equal(fs.readFileSync(t.at('workspaces/mornings.json'), 'utf8'), mine, 'the way it was written stays');
  // A file with a mistake is left for its author, also when the app changes the workspace meanwhile.
  t.put('workspaces/mornings.json', '{ oops');
  await until(() => t.snap().custom.problems.length === 1);
  t.rpc.renameDesk({ deskId: desk.id, name: 'Changed' });
  await wait(1500);
  assert.equal(fs.readFileSync(t.at('workspaces/mornings.json'), 'utf8'), '{ oops');
  // A new file is a new workspace, and a deleted one comes back.
  t.put('workspaces/second.json', { name: 'Second', widgets: [{ kind: 'orders', x: 0, y: 0, w: 6, h: 6 }] });
  await until(() => t.snap().desks.length === 2);
  await wait(600);
  fs.rmSync(t.at('workspaces/second.json'));
  await until(() => fs.existsSync(t.at('workspaces/second.json')));
  await t.rpc.removeDesk({ deskId: t.snap().desks[1].id });
  await wait(1500);
  assert.ok(!fs.existsSync(t.at('workspaces/second.json')));
  assert.equal(t.snap().desks.length, 1);
  t.engine.close();
  const again = start(t.dir);
  assert.equal(again.snap().desks.length, 1, 'a restart makes no copies');
  again.engine.close();
});

test('looks and panels of an earlier version are taken over', () => {
  const dir = temp();
  fs.mkdirSync(path.join(dir, 'panels'));
  fs.writeFileSync(path.join(dir, 'panels/panel_ab12.json'), JSON.stringify({ id: 'panel_ab12', title: 'Old -- one', html: '<b>hi</b>', version: 3, sites: ['youtube.com'] }));
  const first = start(dir);
  first.engine.close();
  const s = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ ...s, look: THEMES.blocks }));
  const t = start(dir);
  assert.equal(t.snap().settings.look.name, 'Blocks');
  const [p] = t.snap().panels;
  assert.deepEqual([p.id, p.html, p.sites], ['panel_ab12', '<b>hi</b>', ['youtube.com']]);
  t.engine.close();
});

test('limits are kept with the keys, not in the files', async () => {
  const t = start();
  const account = t.snap().settings.accounts[0];
  assert.ok(!t.events.some(([e]) => e === 'vault'), 'first limits need no key store');
  await t.rpc.saveAccount({ account: { ...account, limits: { ...account.limits, maxOrderUsd: 50 } } });
  const saved = t.events.filter(([e]) => e === 'vault').at(-1)![1];
  assert.equal(saved.name, 'limits');
  assert.equal(JSON.parse(saved.values[account.id]).maxOrderUsd, 50);
  t.engine.close();
  const file = path.join(t.dir, 'settings.json');
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(s.accounts.every((a: any) => !a.limits));
  s.accounts[0].limits = { ...account.limits, maxOrderUsd: 4000 };
  fs.writeFileSync(file, JSON.stringify(s));
  const same = start(t.dir, { limits: saved.values });
  assert.equal(same.snap().settings.accounts[0].limits.maxOrderUsd, 50, 'the file has no say');
  assert.ok(!('limits' in same.e.secrets));
  same.engine.close();
  const locked = start(t.dir, {}, 'locked');
  assert.ok(locked.snap().notices.some((n: any) => /limits could not be opened/.test(n.title)));
  assert.ok(!locked.events.some(([e]) => e === 'vault'));
  locked.engine.close();
});

test('limits of an earlier version move over, and stay in the file without a key store', () => {
  for (const where of ['vault', 'file'] as const) {
    const dir = temp();
    const old = start(dir, {}, 'file');
    old.engine.close();
    const file = path.join(dir, 'settings.json');
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    s.accounts[0].limits.maxOrderUsd = 77;
    fs.writeFileSync(file, JSON.stringify(s));
    const t = start(dir, {}, where);
    assert.equal(t.snap().settings.accounts[0].limits.maxOrderUsd, 77);
    assert.equal(t.events.some(([e]) => e === 'vault'), where === 'vault');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).accounts[0].limits?.maxOrderUsd, where === 'file' ? 77 : undefined);
    t.engine.close();
  }
});

test('the AI can open the limits, and only the user changes them', async () => {
  const t = start();
  const [desk] = t.snap().desks;
  const account = t.snap().settings.accounts[0];
  const ask = () => t.e.askLimits(desk.id, { account: account.name, limit: 'maxOrderUsd', needed: '$100', reason: 'You asked for a $100 order', outside: false }, new AbortController().signal);
  const first = ask();
  assert.throws(ask, /already/);
  assert.equal(t.snap().limitsAsk.account, account.id);
  assert.equal(t.snap().settings.accounts[0].limits.maxOrderUsd, account.limits.maxOrderUsd);
  t.rpc.limitsDone({ id: t.snap().limitsAsk.id });
  assert.match(await first, /left the limits .* as they were/);
  assert.equal(t.snap().limitsAsk, null);
  const second = ask();
  await t.rpc.saveAccount({ account: { ...account, limits: { ...account.limits, maxOrderUsd: 150 } } });
  t.rpc.limitsDone({ id: t.snap().limitsAsk.id });
  assert.match(await second, /changed the limits.*"maxOrderUsd":150/);
  const third = ask();
  t.rpc.stopAgent({ deskId: desk.id });
  assert.match(await third, /stopped/);
  t.engine.close();
});

test('sharing leaves out what is about the user, and taking over keeps what they had', async () => {
  const t = start();
  const [desk] = t.snap().desks;
  t.e.savePanel({ title: 'Stream', html: '<b>live</b>', sites: ['youtube.com'] });
  const [panel] = t.snap().panels;
  t.e.layout(desk.id, [
    { kind: 'chart', props: { exchange: 'okx', symbol: 'BTC/USDT', timeframe: '1h' }, x: 0, y: 0, w: 6, h: 6 },
    { kind: 'ticket', props: { exchange: 'okx', symbol: 'BTC/USDT', account: 'My secret account' }, x: 6, y: 0, w: 6, h: 6 },
    { kind: 'note', title: 'My plan', props: { markdown: 'private words' }, x: 0, y: 6, w: 6, h: 6 },
    { kind: 'panel', props: { id: panel.id }, x: 6, y: 6, w: 6, h: 6 },
  ], 'replace');
  t.rpc.chooseCustom({ theme: 'candy', layout: 'trader' });
  const made = t.rpc.share({ name: 'Mine', parts: { theme: true, layout: true, keys: true, workspace: true }, deskId: desk.id });
  assert.deepEqual(made.left, ['My plan']);
  const text = fs.readFileSync(t.at(made.file), 'utf8');
  assert.doesNotMatch(text, /secret|private/);
  t.engine.close();

  const o = start();
  const seen = o.rpc.readShared({ text });
  assert.deepEqual([seen.theme.name, seen.layout, seen.workspace.windows, seen.newSites], ['Candy', 'Trader', 3, ['youtube.com']]);
  const { deskId } = o.rpc.takeShared({ text, parts: { theme: true, layout: true, workspace: true } });
  const snap = o.snap();
  assert.equal(snap.desks.length, 2);
  assert.equal(snap.settings.look.name, 'Candy');
  assert.deepEqual([snap.custom.theme, snap.custom.layout], ['candy-2', 'trader-2']);
  const added = snap.desks.find((d: any) => d.id === deskId);
  const p = snap.panels.find((x: any) => x.id === added.widgets.find((w: any) => w.kind === 'panel').props.id);
  assert.equal(p.sites, undefined, 'its websites were not ticked');
  assert.deepEqual(snap.settings.panelAccess?.sites ?? [], []);
  o.rpc.takeShared({ text, parts: { workspace: true, sites: true } });
  assert.deepEqual(o.snap().settings.panelAccess.sites, ['youtube.com']);
  const evil = JSON.parse(text);
  evil.workspace.widgets.push({ kind: 'feed', props: { server: 'x', tool: 'y' }, x: 0, y: 20, w: 4, h: 4 });
  assert.equal(o.rpc.readShared({ text: JSON.stringify(evil) }).workspace.windows, 3);
  evil.theme.colors.text = 'url(https://x)';
  assert.throws(() => o.rpc.readShared({ text: JSON.stringify(evil) }), /theme/);
  assert.throws(() => o.rpc.readShared({ text: '{}' }), /not a file/);
  o.engine.close();
});

test('the AI in the app reaches only the files that are for this', () => {
  const t = start();
  const c = t.e.custom;
  for (const bad of ['../settings.json', 'themes/../../settings.json', 'workspaces/a.json', 'panels/a.html', 'AGENTS.md', '/etc/passwd']) assert.throws(() => c.write(bad, '{}'), /not one of the files/);
  assert.throws(() => c.read('../settings.json'), /not one of the files/);
  assert.throws(() => c.write('settings.json', '{"theme":"nope"}'), /no theme/);
  c.write('layouts/right.json', JSON.stringify({ name: 'Right', sidebar: { side: 'right', items: ['workspaces'] } }));
  c.write('settings.json', '{"theme":"light","layout":"right"}');
  assert.equal(t.snap().custom.layout, 'right');
  assert.throws(() => c.write('layouts/right.json', null), /in use/);
  t.engine.close();
});
