import { app, BrowserWindow, ipcMain, Menu, nativeImage, Notification, protocol, session, shell, Tray, utilityProcess, type UtilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { PanelSpec } from '../shared/types';
import { panelDocument, PANEL_CSP } from './panel';
import { routeOther } from '../engine/proxy';
import { release, version } from '../shared/release';
import { Updates } from './updates';
import { Vault } from './vault';

const here = import.meta.dirname;
const root = path.join(here, '..');

if (process.env.HARNESS_DATA) app.setPath('userData', path.resolve(process.env.HARNESS_DATA));
if (!app.requestSingleInstanceLock()) app.quit(); // two copies would both run the same strategies

// Only the engine process uses the network, through Node. Chromium itself gets none, which also closes the paths a
// content security policy does not cover, such as WebRTC and DNS lookups from an AI-written panel.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
app.commandLine.appendSwitch('proxy-server', 'http://127.0.0.1:9');
app.commandLine.appendSwitch('proxy-bypass-list', '<-loopback>');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'panel', privileges: { standard: true, secure: true } },
]);

let win: BrowserWindow | undefined;
let tray: Tray | undefined;
let engine: UtilityProcess | undefined;
let vault: Vault;
let updates: Updates;
let quitting = false;
let reopen = false;
let nextId = 1;
let panels: PanelSpec[] = [];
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
      if (message.event === 'notice') notify(message.payload.title, message.payload.text, message.payload.level === 'critical');
      if (message.event === 'attention') notify('Your approval is needed', message.payload.title, true);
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
    if (quitting) return;
    notify('The trading engine stopped', `It exited with code ${code} and is restarting. Strategies stay stopped until you start them again.`, true);
    setTimeout(startEngine, 1500);
  });
  child.postMessage({ start: { dir, secrets: vault.all(), playbooks: path.join(root, 'playbooks').replace('app.asar', 'app.asar.unpacked') } });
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
    const allowed = event.isMainFrame ? 'app://ui/' : 'panel://';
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
    return new Response(panelDocument(panel), { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': PANEL_CSP } });
  });
  // The window itself never talks to the network. The engine process does, and it is not affected by this.
  session.defaultSession.webRequest.onBeforeRequest((details, done) => done({ cancel: !/^(app|panel|data|devtools|blob):/.test(details.url) }));
  session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false));

  vault = new Vault(path.join(app.getPath('userData'), 'keys.bin'));
  let unlocking = vault.saved && process.platform === 'darwin';

  const fromUi = (event: Electron.IpcMainInvokeEvent) => {
    if (event.senderFrame !== win?.webContents.mainFrame) throw new Error('Refused');
  };
  ipcMain.handle('call', async (event, method: string, args: any) => {
    fromUi(event);
    const result = await call({ method, args });
    if (method === 'snapshot') panels = (result as any).panels;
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
  ipcMain.handle('vault', (event) => {
    fromUi(event);
    return { persistent: vault.persistent, problem: vault.problem, unlocking };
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
  ipcMain.handle('openData', (event) => {
    fromUi(event);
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
