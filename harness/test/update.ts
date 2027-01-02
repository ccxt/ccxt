// Builds two versions under another name, serves the second one from this computer, and checks that the first turns into it.
// It never reaches the real update channel or the real counts. Run with: npm run test:update (Linux server: xvfb-run -a, and APPIMAGE_EXTRACT_AND_RUN=1 if it has no FUSE)
// INSTALL_DIR=/Applications tests replacing an app there. By default the app lives in a temporary folder.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { extractFile, uncache } from '@electron/asar';
import { _electron } from 'playwright-core';

const NAME = 'CCXT Harness Update Test';
const mac = process.platform === 'darwin';
const win = process.platform === 'win32';
const root = path.join(import.meta.dirname, '..');
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'harness-update-'))); // on a Mac the temporary folder is a link, and a running app shows its real place
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const counts: any[] = [];
let feed = '';
let file: Uint8Array = Buffer.alloc(0);
let downloads = 0;
const server = http.createServer((req, res) => {
  if (req.url === '/latest.json') return void res.end(feed);
  if (req.url === '/file') {
    downloads++;
    return void res.end(file);
  }
  let body = '';
  req.on('data', (d) => (body += d)).on('end', () => {
    counts.push(JSON.parse(body));
    res.end('{}');
  });
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as any).port}`;
const config = path.join(work, 'release.json');
fs.writeFileSync(config, JSON.stringify({ feed: `${base}/latest.json`, publicKey: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), usage: { url: `${base}/count`, key: 'test' } }));

const build = (version: string, target: string) => {
  const out = path.join(work, version);
  const env = { ...process.env, RELEASE_CONFIG: config, RELEASE_VERSION: version };
  execFileSync(process.execPath, ['build.mjs'], { cwd: root, env, stdio: 'pipe' });
  execFileSync(process.execPath, ['node_modules/electron-builder/cli.js', mac ? '--mac' : win ? '--win' : '--linux', target, ...(mac ? ['--arm64'] : win ? ['--x64'] : []), `-c.productName=${NAME}`, '-c.appId=com.ccxt.harness.updatetest', `-c.extraMetadata.version=${version}`, `-c.extraMetadata.productName=${NAME}`, `-c.directories.output=${out}`], { cwd: root, env, stdio: 'pipe' });
  // Electron names the data folder after this. With the real name, a test copy opened by macOS would use the person's own data.
  const asar = path.join(out, mac ? `mac-arm64/${NAME}.app/Contents/Resources/app.asar` : `${win ? 'win' : 'linux'}-unpacked/resources/app.asar`);
  assert.equal(JSON.parse(extractFile(asar, 'package.json').toString()).productName, NAME);
  return out;
};
const publish = (version: string, bytes: Uint8Array, change: object = {}) => {
  file = bytes;
  const manifest = JSON.stringify({ version, date: '', notes: 'A test version', page: base, files: { [`${process.platform}-${process.arch}`]: { url: `${base}/file`, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), size: bytes.length, ...change } } });
  feed = JSON.stringify({ manifest, signature: crypto.sign(null, Buffer.from(manifest), privateKey).toString('base64') });
};

const old = build('0.1.0', win ? 'nsis' : mac ? 'dir' : 'AppImage');
const setup = (dir: string) => path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.exe'))!);
let exe: string;
let installed: string;
let next: Buffer<ArrayBufferLike>;
if (mac) {
  installed = path.join(process.env.INSTALL_DIR ?? work, `${NAME}.app`);
  assert.ok(!fs.existsSync(installed), `${installed} is there already`);
  execFileSync('ditto', [path.join(old, 'mac-arm64', `${NAME}.app`), installed]);
  exe = path.join(installed, 'Contents/MacOS', NAME);
  const out = build('0.1.1', 'zip');
  next = fs.readFileSync(path.join(out, fs.readdirSync(out).find((f) => f.endsWith('.zip'))!));
} else if (win) {
  installed = path.join(work, 'installed');
  execFileSync(setup(old), ['/S', `/D=${installed}`]);
  exe = path.join(installed, `${NAME}.exe`);
  assert.ok(fs.existsSync(exe), 'the installer did not install');
  next = fs.readFileSync(setup(build('0.1.1', 'nsis')));
} else {
  // One file, which replaces itself.
  const image = (dir: string) => path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.AppImage'))!);
  exe = installed = path.join(work, 'App.AppImage');
  fs.copyFileSync(image(old), installed);
  next = fs.readFileSync(image(build('0.1.1', 'AppImage')));
}
/** The installer is still at work for a while after the app has quit. */
const inAsar = () => {
  const asar = path.join(installed, 'resources/app.asar');
  try {
    uncache(asar);
    return JSON.parse(extractFile(asar, 'package.json').toString()).version as string;
  } catch {
    return 'nothing';
  }
};
// As a table, tasklist cuts long names short.
const running = () => execFileSync('tasklist', ['/FI', `IMAGENAME eq ${NAME}.exe`, '/NH', '/FO', 'CSV'], { encoding: 'utf8' }).includes('.exe');
const now = () => (win ? inAsar() : mac ? execFileSync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', path.join(installed, 'Contents/Info.plist')], { encoding: 'utf8' }).trim() : fs.readFileSync(installed).equals(next) ? '0.1.1' : '0.1.0');
/** Every process that the AppImage started carries its path. */
const fromImage = () => fs.readdirSync('/proc').filter((p) => {
  try {
    return /^\d+$/.test(p) && fs.readFileSync(`/proc/${p}/environ`, 'utf8').split('\0').includes(`APPIMAGE=${installed}`);
  } catch {
    return false;
  }
}).map(Number);
const data = path.join(work, 'data');
const launch = async () => {
  const app = await _electron.launch({ executablePath: exe, args: [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(mac ? ['--use-mock-keychain'] : ['--password-store=basic'])], cwd: work, env: { ...process.env, HARNESS_DATA: data, ...(process.getuid?.() === 0 && { ELECTRON_DISABLE_SANDBOX: '1' }) } as any });
  return { app, page: await app.firstWindow() };
};
const phase = async (page: any, want: string) => {
  let u: any;
  for (const end = Date.now() + 60_000; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if ((u = await page.evaluate(() => window.harness.update())).phase === want) return u;
  throw new Error(`Waited for ${want}, and it is ${JSON.stringify(u)}`);
};
const gone = async (app: any, work: () => Promise<unknown>) => {
  const pid = app.process().pid;
  await work().catch(() => {});
  for (let i = 0; i < 100; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('The app did not quit');
};
const ok = (text: string) => console.log(`ok    ${text}`);

try {
  // 1. A file that does not match its fingerprint, then a feed signed by someone else.
  publish('0.1.1', next, { sha256: 'f'.repeat(64) });
  let { app, page } = await launch();
  await page.getByText('May this app count you').waitFor();
  assert.equal(counts.length, 0);
  await page.getByRole('button', { name: 'Yes, count me' }).click();
  while (counts.length < 2) await new Promise((r) => setTimeout(r, 100));
  ok(`counts only after a yes: ${counts.map((c) => c.event).join(', ')}`);
  assert.match((await phase(page, 'failed')).text, /fingerprint/);
  ok('a changed download is refused');
  publish('0.1.1', next);
  feed = feed.replace('0.1.1', '0.1.2');
  await page.evaluate(() => window.harness.update('check'));
  for (let u: any; !/right key/.test(u?.text); await new Promise((r) => setTimeout(r, 100))) u = await page.evaluate(() => window.harness.update());
  ok('an update with a wrong signature is refused');

  // 2. A good one waits until the app quits.
  publish('0.1.1', next);
  await page.evaluate(() => window.harness.update('check'));
  await phase(page, 'ready');
  await page.getByRole('button', { name: 'Restart to update' }).waitFor();
  if (process.env.SHOTS) {
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'General', exact: true }).click();
    await page.getByRole('heading', { name: 'Updates' }).scrollIntoViewIfNeeded();
    fs.mkdirSync(process.env.SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(process.env.SHOTS, 'update-ready.png') });
    await page.keyboard.press('Escape');
  }
  assert.equal(now(), '0.1.0', 'nothing is replaced while the app runs');
  await gone(app, () => page.getByRole('button', { name: 'Restart to update' }).first().click());
  for (let i = 0; win && i < 300 && now() !== '0.1.1'; i++) await new Promise((r) => setTimeout(r, 200));
  assert.equal(now(), '0.1.1');
  ok('restart installs the new version');
  if (mac) {
    execFileSync('codesign', ['--verify', '--deep', '--strict', installed]);
    let pid = '';
    for (let i = 0; i < 100 && !pid; i++) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        pid = execFileSync('pgrep', ['-xf', exe], { encoding: 'utf8' }).trim().split('\n')[0];
      } catch {
        // Not started yet.
      }
    }
    assert.ok(pid, 'the new version did not open');
    ok('the new version opened by itself');
    process.kill(Number(pid));
    await new Promise((r) => setTimeout(r, 6000));
    ({ app, page } = await launch());
    await phase(page, 'current');
    assert.deepEqual(await page.evaluate(() => window.harness.call('snapshot').then((s) => s.settings.usage.allowed)), true);
    ok('the new version kept the data and is up to date');
    await gone(app, () => app.close());

    // 3. As a person does it: opened by macOS rather than by this test, so the app stands on its own permissions, then quit.
    const own = path.join(os.homedir(), 'Library/Application Support', NAME);
    assert.ok(!fs.existsSync(own), `${own} is there already`);
    try {
      fs.rmSync(installed, { recursive: true });
      execFileSync('ditto', [path.join(old, 'mac-arm64', `${NAME}.app`), installed]);
      execFileSync('open', [installed]);
      const waiting = path.join(own, 'updates/next/app');
      for (let i = 0; i < 300 && !fs.existsSync(waiting); i++) await new Promise((r) => setTimeout(r, 200));
      await new Promise((r) => setTimeout(r, 8000)); // unpacking and checking the signature
      const running = Number(execFileSync('pgrep', ['-xf', exe], { encoding: 'utf8' }).trim().split('\n')[0]);
      await gone({ process: () => ({ pid: running }) }, async () => process.kill(running, 'SIGTERM'));
      assert.equal(now(), '0.1.1');
      ok('opened by macOS, it updates itself on quitting');
    } finally {
      fs.rmSync(own, { recursive: true, force: true });
    }
  } else if (win) {
    for (let i = 0; i < 300 && !running(); i++) await new Promise((r) => setTimeout(r, 200));
    assert.ok(running(), 'the new version did not open');
    ok('the new version opened by itself');
    await new Promise((r) => setTimeout(r, 3000));
    execFileSync('taskkill', ['/F', '/T', '/IM', `${NAME}.exe`], { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 2000));
    ({ app, page } = await launch());
    await phase(page, 'current');
    assert.deepEqual(await page.evaluate(() => window.harness.call('snapshot').then((s) => s.settings.usage.allowed)), true);
    ok('the new version kept the data and is up to date');
    await gone(app, () => app.close());
  } else {
    await new Promise((r) => setTimeout(r, 8000)); // long enough to unpack, start, and fail if it is going to
    const pids = fromImage();
    assert.ok(pids.length, 'the new version did not open');
    ok('the new version opened by itself');
    for (const pid of pids) {
      try {
        process.kill(pid);
      } catch {
        // It went with its parent.
      }
    }
    for (let i = 0; i < 50 && fromImage().length; i++) await new Promise((r) => setTimeout(r, 200));
    ({ app, page } = await launch());
    await phase(page, 'current');
    assert.deepEqual(await page.evaluate(() => window.harness.call('snapshot').then((s) => s.settings.usage.allowed)), true);
    ok('the new version kept the data and is up to date');
    await gone(app, () => app.close());
  }
  assert.ok(downloads >= 2);
  console.log('\nAll passed');
} finally {
  server.close();
  if (mac) fs.rmSync(installed, { recursive: true, force: true });
  if (win) {
    try {
      execFileSync('taskkill', ['/F', '/T', '/IM', `${NAME}.exe`], { stdio: 'ignore' });
    } catch {
      // It is not running.
    }
    execFileSync(path.join(installed, `Uninstall ${NAME}.exe`), ['/S'], { stdio: 'ignore' });
    await new Promise((r) => setTimeout(r, 5000));
    fs.rmSync(path.join(process.env.APPDATA!, NAME), { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}
process.exit(0);
