import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { newer, type Manifest, type ReleaseConfig, type UpdateFile, type UpdateState } from '../shared/release';

const run = promisify(execFile);
const EVERY = 6 * 3_600_000;
const MAX_BYTES = 1_000_000_000;

/** Reads a feed and refuses anything the release key did not sign. */
export function readFeed(text: string, publicKey: string): Manifest {
  const { manifest, signature } = JSON.parse(text);
  const key = crypto.createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
  if (typeof manifest !== 'string' || typeof signature !== 'string' || !crypto.verify(null, Buffer.from(manifest), key, Buffer.from(signature, 'base64'))) throw new Error('The update is not signed with the right key, so it was refused');
  const m: Manifest = JSON.parse(manifest);
  if (!/^\d+\.\d+\.\d+$/.test(m.version)) throw new Error('The update has no valid version');
  return m;
}

async function sha256(file: string) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** Moves within a disk, or copies when the two places are on different ones. */
function move(from: string, to: string) {
  try {
    fs.renameSync(from, to);
  } catch (e: any) {
    if (e.code !== 'EXDEV') throw e;
    if (process.platform === 'darwin') execFileSync('/usr/bin/ditto', [from, to]);
    else fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

export interface UpdateOptions {
  config: ReleaseConfig;
  version: string;
  /** Where downloads wait, and where the previous version is kept. */
  dir: string;
  packaged: boolean;
  changed(state: UpdateState): void;
}

/**
 * Checks, downloads and verifies in the background, and swaps the app when it quits, never while it runs.
 * Electron's own updater needs an Apple Developer ID. This one trusts the release key instead.
 */
export class Updates {
  state: UpdateState;
  private prefs: string;
  /** The app on disk: the .app folder on a Mac, the program on Windows, the AppImage file on Linux. */
  private target?: string;
  private staged?: string;
  private busy = false;
  private timer?: NodeJS.Timeout;

  constructor(private o: UpdateOptions) {
    this.prefs = path.join(o.dir, 'settings.json');
    let auto = true;
    try {
      auto = JSON.parse(fs.readFileSync(this.prefs, 'utf8')).auto !== false;
    } catch {
      // Not saved yet, so the default holds.
    }
    if (process.platform === 'darwin') this.target = path.resolve(process.execPath, '../../..');
    // Another program's AppImage, such as a terminal, passes its own APPIMAGE on to whatever it starts. Only the one that holds this program counts.
    else if (process.platform === 'linux') this.target = process.env.APPDIR && process.execPath.startsWith(path.join(process.env.APPDIR, '/')) ? process.env.APPIMAGE : undefined;
    // Only a copy that the installer put there can be replaced by the installer.
    else if (process.platform === 'win32' && fs.readdirSync(path.dirname(process.execPath)).some((f) => /^Uninstall .*\.exe$/.test(f))) this.target = process.execPath;
    const off = !o.packaged ? 'This copy runs from source.' : !o.config.publicKey ? 'This build has no update channel.' : undefined;
    this.state = { phase: off ? 'off' : 'current', auto, text: off };
  }

  start() {
    if (this.state.phase === 'off') return;
    const look = () => void (this.state.auto && this.check());
    setTimeout(look, 5_000);
    this.timer = setInterval(look, EVERY);
  }

  setAuto(auto: boolean) {
    fs.mkdirSync(this.o.dir, { recursive: true });
    fs.writeFileSync(this.prefs, JSON.stringify({ auto }));
    this.set({ auto });
    if (auto) void this.check();
  }

  private set(patch: Partial<UpdateState>) {
    this.state = { ...this.state, ...patch };
    this.o.changed(this.state);
  }

  async check() {
    if (this.busy || this.state.phase === 'off') return;
    this.busy = true;
    const before = this.state;
    try {
      if (!this.staged) this.set({ phase: 'checking', text: undefined });
      const res = await fetch(this.o.config.feed, { signal: AbortSignal.timeout(20_000), cache: 'no-store' });
      if (res.status === 404) return this.set({ phase: 'current', checked: Date.now() }); // nothing has been released yet
      if (!res.ok) throw new Error(`The update server answered ${res.status}`);
      const m = readFeed(await res.text(), this.o.config.publicKey);
      if (!newer(m.version, this.o.version)) return this.set({ phase: 'current', checked: Date.now() });
      if (this.staged && this.state.version === m.version) return this.set({ checked: Date.now() });
      const about = { version: m.version, notes: m.notes, page: m.page, checked: Date.now() };
      const file = m.files[`${process.platform}-${process.arch}`];
      const blocked = !file ? 'There is no automatic update for this system yet.' : this.blocked();
      if (blocked) return this.set({ ...about, phase: 'manual', text: blocked });
      this.staged = undefined;
      this.set({ ...about, phase: 'downloading', percent: 0 });
      this.staged = await this.stage(m.version, file);
      this.set({ phase: 'ready', percent: undefined });
    } catch (e: any) {
      if (this.staged) this.set(before); // an update that is ready stays ready
      else this.set({ phase: 'failed', percent: undefined, text: e.name === 'TimeoutError' || e.message === 'fetch failed' ? 'Could not reach the update server. It tries again later.' : String(e.message).slice(0, 300) });
    } finally {
      this.busy = false;
    }
  }

  /** Reasons this copy cannot replace itself. */
  private blocked() {
    const { target } = this;
    if (!target) return process.platform === 'linux' ? 'This copy was installed as a package. Download the new one and install it the same way. Your data stays.' : 'This copy cannot replace itself. Download the new version.';
    if (/^\/Volumes\/|\/AppTranslocation\//.test(target)) return 'Move the app to your Applications folder to get updates automatically.';
    try {
      fs.accessSync(path.dirname(target), fs.constants.W_OK);
    } catch {
      return `This user may not change ${path.dirname(target)}. Download the new version.`;
    }
  }

  private async stage(version: string, file: UpdateFile) {
    if (new URL(file.url).origin !== new URL(this.o.config.feed).origin) throw new Error('The update points to another site, so it was refused');
    if (!(file.size > 0 && file.size < MAX_BYTES)) throw new Error('The update has a wrong size');
    const dir = path.join(this.o.dir, 'next');
    const saved = path.join(dir, `${version}.download`);
    if (!fs.existsSync(saved) || (await sha256(saved)) !== file.sha256) {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      await this.download(file, saved);
    }
    if (process.platform !== 'darwin') {
      const ready = path.join(dir, process.platform === 'win32' ? 'setup.exe' : 'app');
      fs.copyFileSync(saved, ready);
      fs.chmodSync(ready, 0o755);
      return ready;
    }
    const out = path.join(dir, 'app');
    fs.rmSync(out, { recursive: true, force: true });
    await run('/usr/bin/ditto', ['-x', '-k', saved, out]);
    const name = fs.readdirSync(out).find((f) => f.endsWith('.app'));
    if (!name) throw new Error('The update holds no app');
    const bundle = path.join(out, name);
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle]);
    const read = async (app: string, key: string) => (await run('/usr/bin/plutil', ['-extract', key, 'raw', path.join(app, 'Contents/Info.plist')])).stdout.trim();
    if ((await read(bundle, 'CFBundleShortVersionString')) !== version) throw new Error('The update is not the version it says');
    if ((await read(bundle, 'CFBundleIdentifier')) !== (await read(this.target!, 'CFBundleIdentifier'))) throw new Error('The update is a different app');
    return bundle;
  }

  private async download(file: UpdateFile, to: string) {
    const res = await fetch(file.url, { signal: AbortSignal.timeout(30 * 60_000) });
    if (!res.ok || !res.body) throw new Error(`The download answered ${res.status}`);
    const hash = crypto.createHash('sha256');
    const out = await fs.promises.open(to, 'w');
    let size = 0;
    try {
      for await (const chunk of res.body as any as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > file.size) throw new Error('The download is larger than announced');
        hash.update(chunk);
        await out.write(chunk);
        const percent = Math.floor((size / file.size) * 100);
        if (percent !== this.state.percent) this.set({ percent });
      }
    } finally {
      await out.close();
    }
    if (hash.digest('hex') !== file.sha256) {
      fs.rmSync(to, { force: true });
      throw new Error('The download does not match its fingerprint, so it was thrown away');
    }
  }

  /** Called last, when the engine has stopped. Puts the old app back if the swap fails. */
  apply(reopen = false) {
    clearInterval(this.timer);
    const { staged, target } = this;
    if (!staged || !target) return false;
    if (process.platform === 'win32') {
      // Windows does not let a running program be replaced. The installer waits until this one is gone, and keeps the folder.
      spawn(staged, ['--updated', '/S', ...(reopen ? ['--force-run'] : [])], { detached: true, stdio: 'ignore' }).unref();
      return true;
    }
    const old = path.join(this.o.dir, `previous${path.extname(target)}`);
    try {
      fs.rmSync(old, { recursive: true, force: true });
      move(target, old);
      try {
        move(staged, target);
      } catch (e) {
        fs.rmSync(target, { recursive: true, force: true });
        move(old, target);
        throw e;
      }
      fs.rmSync(path.join(this.o.dir, 'next'), { recursive: true, force: true });
      return true;
    } catch (e) {
      console.error('The update could not be installed', e);
      return false;
    }
  }

  /** Opens the app again once this process is gone. */
  reopen() {
    if (!this.target || process.platform === 'win32') return; // on Windows the installer does it
    const open = process.platform === 'darwin' ? '/usr/bin/open "$1"' : '"$1"';
    spawn('/bin/sh', ['-c', `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done; exec ${open}`, 'sh', this.target], { detached: true, stdio: 'ignore' }).unref();
  }
}
