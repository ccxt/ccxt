import { app, BrowserWindow, ipcMain, Menu, nativeImage, Notification, powerSaveBlocker, protocol, session, shell, Tray, utilityProcess, type UtilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { PanelSpec, Settings, StrategyView } from '../shared/types';
import { PanelNetwork } from './network';
import { panelCsp, panelDocument } from './panel';
import { proxyUrl, routeOther } from '../engine/proxy';
import { release, version } from '../shared/release';
import { Updates } from './updates';
import { Vault } from './vault';

const here = import.meta.dirname;
const root = path.join(here, '..');

if (process.env.HARNESS_DATA) app.setPath('userData', path.resolve(process.env.HARNESS_DATA));
if (!app.requestSingleInstanceLock()) app.quit(); // two copies would both run the same strategies

// Chromium itself gets no network, which also closes the paths a content security policy does not cover, such as WebRTC
// and DNS lookups from an AI-written panel. The app uses the network through Node, in the engine. What panels may reach
// goes through PanelNetwork, once it is up; until then the proxy below leads nowhere.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND , EXCLUDE 127.0.0.1');
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
app.commandLine.appendSwitch('proxy-server', 'http://127.0.0.1:9');
app.commandLine.appendSwitch('proxy-bypass-list', '<-loopback>');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'panel', privileges: { standard: true, secure: true } },
]);

/** What changes the app, as files for the user and their agents. It is a short path that is easy to name, away from the app's own data. */
const customDir = process.env.HARNESS_DATA ? path.join(app.getPath('userData'), 'custom') : path.join(process.env.XDG_CONFIG_HOME || path.join(app.getPath('home'), '.config'), 'ccxt-app');

let win: BrowserWindow | undefined;
let tray: Tray | undefined;
let engine: UtilityProcess | undefined;
let vault: Vault;
let updates: Updates;
let quitting = false;
let reopen = false;
let nextId = 1;
let panels: PanelSpec[] = [];
let settings: Settings | undefined;
let running = false;
let awake: number | undefined;
const network = new PanelNetwork({
  access: () => settings?.panelAccess,
  panels: () => panels,
  upstream: () => (settings && proxyUrl(settings, vault.all(), settings.otherProxy)) ?? process.env.HTTPS_PROXY ?? process.env.https_proxy,
});
/** Connections made under the old rules end when the rules change. */
function useSettings(next: Settings) {
  const rules = (s?: Settings) => JSON.stringify([s?.panelAccess, s?.otherProxy, s?.proxies]);
  const changed = rules(settings) !== rules(next);
  settings = next;
  if (changed) network.reset();
  stayAwake();
}
/** The screen may go dark, but the computer does not go to sleep by itself. Closing the lid still does it. */
function stayAwake() {
  const wanted = running && Boolean(settings?.keepAwake);
  if (wanted === (awake !== undefined)) return;
  if (awake !== undefined) powerSaveBlocker.stop(awake);
  awake = wanted ? powerSaveBlocker.start('prevent-app-suspension') : undefined;
}
let started!: () => void;
/** The window opens before the keys are unlocked, so its first calls wait here. */
const ready = new Promise<void>((resolve) => (started = resolve));
const waiting = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();

function startEngine() {
  const dir = path.join(app.getPath('userData'), 'desk');
  const child = utilityProcess.fork(path.join(here, 'engine.mjs'), [], { serviceName: 'Trading engine', stdio: 'inherit' });
  engine = child;
  child.on('message', (message: any) => {
    if (message.vault) return void vault.set(message.vault.name, message.vault.values ?? undefined).catch((e) => console.error('A sign-in could not be saved', e));
    if (message.event) {
      if (message.event === 'panels') panels = message.payload;
      if (message.event === 'settings') useSettings(message.payload);
      if (message.event === 'strategies') {
        running = message.payload.some((s: StrategyView) => s.status === 'running');
        stayAwake();
      }
      if (message.event === 'notice') notify(message.payload.title, message.payload.text, message.payload.level === 'critical');
      if (message.event === 'attention') notify(message.payload.kind ? 'Your approval is needed' : 'Your AI needs you', message.payload.title, true);
      win?.webContents.send('event', message.event, message.payload);
      return;
    }
    const call = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error !== undefined) call?.reject(new Error(message.error));
    else call?.resolve(message.result);
  });
  child.on('exit', (code) => {
    for (const w of waiting.values()) w.reject(new Error('The trading engine stopped'));
    waiting.clear();
    running = false;
    stayAwake();
    if (quitting) return;
    notify('The trading engine stopped', `It exited with code ${code} and is restarting. ${settings?.resumeStrategies ? 'Strategies start again once prices and accounts answer.' : 'Strategies stay stopped until you start them again.'}`, true);
    setTimeout(startEngine, 1500);
  });
  child.postMessage({ start: { dir, custom: customDir, limits: vault.limits, secrets: vault.all(), playbooks: path.join(root, 'playbooks').replace('app.asar', 'app.asar.unpacked') } });
  started();
}

/** Updates are fetched by this process, so it follows the same choice as the engine. */
function routeUpdates() {
  try {
    routeOther(JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'desk', 'settings.json'), 'utf8')), vault.all());
  } catch {
    // No settings yet, so no proxy either.
  }
}

async function call(message: Record<string, unknown>) {
  await ready;
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    engine!.postMessage({ id, ...message });
  });
}

function notify(title: string, body: string, urgent: boolean) {
  if (!urgent && win?.isFocused()) return; // the app already shows it
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body: body.slice(0, 300), urgency: urgent ? 'critical' : 'normal' });
  n.on('click', showWindow);
  n.show();
}

function showWindow() {
  if (!win) createWindow();
  win?.show();
  win?.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1560, height: 960, minWidth: 980, minHeight: 640, show: false, backgroundColor: '#10151b', title: 'CCXT Harness',
    ...(process.platform !== 'darwin' && { icon: path.join(here, 'icons', 'icon.png') }),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default', autoHideMenuBar: true,
    webPreferences: { preload: path.join(here, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  const { webContents } = win;
  webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  // Nothing may leave through navigation, neither the app itself nor a custom panel changing its own address.
  webContents.on('will-frame-navigate', (event) => {
    // A frame inside a panel may only hold a website. Which one is decided where its request is made, below.
    const allowed = event.isMainFrame ? 'app://ui/' : event.frame?.parent?.parent ? 'https://' : 'panel://';
    if (!event.url.startsWith(allowed)) event.preventDefault();
  });
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault(); // strategies keep running; the tray icon says so and is where to quit
    win?.hide();
  });
  win.once('ready-to-show', () => win?.show());
  void win.loadURL('app://ui/index.html');
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' };
const APP_CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; frame-src panel:; connect-src 'none'; base-uri 'none'; form-action 'none'";

app.on('second-instance', showWindow);
app.on('activate', showWindow);
app.on('window-all-closed', () => {});
app.on('before-quit', (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  let finished = false;
  const done = () => {
    if (finished) return;
    finished = true;
    updates?.apply(reopen);
    if (reopen) updates.reopen();
    app.exit(0);
  };
  if (!engine) return done();
  engine.once('exit', done);
  engine.postMessage({ close: true });
  setTimeout(done, 5000);
});

void app.whenReady().then(async () => {
  const ui = path.join(here, 'ui');
  protocol.handle('app', async (request) => {
    const file = path.normalize(path.join(ui, decodeURIComponent(new URL(request.url).pathname)));
    if (!file.startsWith(ui + path.sep) || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
    return new Response(new Uint8Array(fs.readFileSync(file)), { headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'content-security-policy': APP_CSP } });
  });
  protocol.handle('panel', (request) => {
    const panel = panels.find((p) => p.id === new URL(request.url).hostname || p.id === new URL(request.url).pathname.slice(1));
    if (!panel) return new Response('Not found', { status: 404 });
    return new Response(panelDocument(panel), { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': panelCsp(network.reach(panel.id)), 'cache-control': 'no-store' } });
  });
  // The window itself never talks to the network, only panels do, as far as the user allows. The engine is not affected.
  const web = session.defaultSession;
  web.webRequest.onBeforeRequest((details, done) => done({ cancel: !/^(app|panel|data|devtools|blob):/.test(details.url) && !network.allows(details) }));
  // Video sites want to know which app shows them. A page from panel:// sends nothing by itself.
  web.webRequest.onBeforeSendHeaders((details, done) => done({ requestHeaders: details.resourceType === 'subFrame' && !details.requestHeaders.Referer ? { ...details.requestHeaders, Referer: 'https://com.ccxt.harness/' } : details.requestHeaders }));
  web.setPermissionRequestHandler((_, __, done) => done(false));
  web.setPermissionCheckHandler((_, __, origin) => origin.startsWith('app://'));
  web.on('will-download', (event) => event.preventDefault());
  app.on('login', (event, _, __, info, answer) => {
    if (!info.isProxy || info.host !== '127.0.0.1' || info.port !== network.port) return;
    event.preventDefault();
    answer(network.user, network.password);
  });
  await network.start();
  await web.setProxy({ proxyRules: `http://127.0.0.1:${network.port}`, proxyBypassRules: '<-loopback>' });

  vault = new Vault(path.join(app.getPath('userData'), 'keys.bin'));
  let unlocking = vault.saved && process.platform === 'darwin';

  const fromUi = (event: Electron.IpcMainInvokeEvent) => {
    if (event.senderFrame !== win?.webContents.mainFrame) throw new Error('Refused');
  };
  ipcMain.handle('call', async (event, method: string, args: any) => {
    fromUi(event);
    const result = await call({ method, args });
    if (method === 'snapshot') {
      panels = (result as any).panels;
      useSettings((result as any).settings);
    }
    // Saved only after the engine accepted the change.
    if (args?.secrets) {
      const name = { saveAccount: `account:${args.account?.id}`, saveProvider: `provider:${args.provider?.id}`, saveMcp: `mcp:${args.id}`, saveTelegram: 'telegram', saveProxy: `proxy:${args.proxy?.id}` }[method];
      if (name) await vault.set(name, args.secrets);
    }
    if (method === 'removeAccount') await vault.set(`account:${args.id}`, undefined);
    if (method === 'removeTelegram') await vault.set('telegram', undefined);
    if (method === 'removeProxy') await vault.set(`proxy:${args.id}`, undefined);
    if (method === 'saveProxy' || method === 'useProxy') routeUpdates();
    return result;
  });
  ipcMain.handle('panel', (event, desk: string, method: string, args: unknown) => {
    fromUi(event);
    return call({ panel: desk, method, args });
  });
  /** For the AI's look at its own work. The window asks for it, so it can leave out dialogs. */
  ipcMain.handle('picture', async (event, area: Electron.Rectangle) => {
    fromUi(event);
    if (!win?.isVisible() || win.isMinimized()) return;
    const zoom = win.webContents.getZoomFactor();
    const [x, y, width, height] = [area.x, area.y, area.width, area.height].map((n) => Math.round(Number(n) * zoom));
    if (!(width > 0 && height > 0)) return;
    const image = await Promise.race([win.webContents.capturePage({ x, y, width, height }), new Promise<undefined>((r) => setTimeout(r, 4000))]);
    if (!image || image.isEmpty()) return;
    return (image.getSize().width > 1400 ? image.resize({ width: 1400, quality: 'best' }) : image).toJPEG(82).toString('base64');
  });
  ipcMain.handle('vault', (event) => {
    fromUi(event);
    return { persistent: vault.persistent, problem: vault.problem, unlocking, bare: process.platform === 'linux' && app.isPackaged && app.commandLine.hasSwitch('no-sandbox') };
  });
  updates = new Updates({ config: release, version, dir: path.join(app.getPath('userData'), 'updates'), packaged: app.isPackaged, changed: (state) => win?.webContents.send('event', 'update', state) });
  ipcMain.handle('update', (event, action: string, value: unknown) => {
    fromUi(event);
    if (action === 'check') void updates.check();
    if (action === 'auto') updates.setAuto(Boolean(value));
    if (action === 'restart' && updates.state.phase === 'ready') {
      reopen = true;
      app.quit();
    }
    return updates.state;
  });
  ipcMain.handle('openData', (event, what?: string) => {
    fromUi(event);
    if (what === 'custom') return shell.openPath(customDir);
    if (typeof what === 'string' && /^shared\/[\w.-]+\.json$/.test(what)) return shell.showItemInFolder(path.join(customDir, what));
    return shell.openPath(path.join(app.getPath('userData'), 'desk'));
  });

  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]) : null);
  try {
    const mac = process.platform === 'darwin';
    const icon = nativeImage.createFromBuffer(fs.readFileSync(path.join(here, mac ? 'tray-mac.png' : 'tray.png')), { scaleFactor: mac ? 2 : 1 });
    if (mac) icon.setTemplateImage(true);
    tray = new Tray(icon);
    tray.setToolTip('CCXT Harness is running');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open CCXT Harness', click: showWindow },
      { label: 'Halt all trading', click: () => void call({ method: 'halt', args: {} }).catch(() => {}) },
      { type: 'separator' },
      { label: 'Quit (stops strategies)', click: () => app.quit() },
    ]));
    tray.on('click', showWindow);
  } catch {
    // Some Linux desktops have no tray. The window can still be reopened by starting the app again.
  }
  createWindow();
  await vault.open();
  unlocking = false;
  startEngine();
  routeUpdates();
  updates.start();
});
