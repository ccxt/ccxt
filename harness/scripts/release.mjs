// Makes a release that installed copies pick up by themselves.
//   npm run release -- key                     once: makes the release key on this computer and puts its public half in release.json
// The GitHub workflow "Harness release" does the rest for Mac, Windows, Linux and Android (next, pack, sign, publish). From a Mac, for Macs only:
//   npm run release -- build "What changed"    tests, builds and signs the version in package.json. Publishes nothing.
//   npm run release -- publish                 puts that build on GitHub. Every copy installs it within about 6 hours plus the next quit.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = 'pcriadoperez/ccxt';
const CHANNEL = 'harness-updates';
const KEY = process.env.RELEASE_KEY ?? path.join(os.homedir(), '.config/ccxt-harness/release-key.pem');
const OUT = 'release/publish';
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });
const read = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim();
const stop = (text) => {
  console.error(text);
  process.exit(1);
};
const publicHalf = (key) => crypto.createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
const config = JSON.parse(fs.readFileSync('release.json', 'utf8'));
const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const [what, notes] = process.argv.slice(2);
/** What an installed copy asks for, and the file that updates it. */
const UPDATES = { 'darwin-arm64': 'mac-arm64.zip', 'win32-x64': 'win-x64.exe', 'linux-x64': 'linux-x64.AppImage', android: 'android.apk' };
/** Names that stay the same from version to version, for links that people share. */
const INSTALLERS = { 'mac-arm64.dmg': 'CCXT-Harness-Apple-silicon.dmg', 'win-x64.exe': 'CCXT-Harness-Windows.exe', 'linux-x64.deb': 'CCXT-Harness-Linux.deb', 'linux-x64.AppImage': 'CCXT-Harness-Linux.AppImage', 'android.apk': 'CCXT-Harness-Android.apk' };
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const node = (...args) => run(process.execPath, ...args);
const npm = (...args) => execFileSync('npm', args, { stdio: 'inherit', shell: process.platform === 'win32' });
const exists = (tag) => {
  try {
    execFileSync('gh', ['release', 'view', tag, '-R', REPO], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

/** From the file on this computer, or from RELEASE_KEY_PEM, which the GitHub workflow sets. */
function signingKey() {
  if (!process.env.RELEASE_KEY_PEM && !fs.existsSync(KEY)) stop(`The release key is not at ${KEY}`);
  const key = crypto.createPrivateKey(process.env.RELEASE_KEY_PEM ?? fs.readFileSync(KEY));
  if (publicHalf(key) !== config.publicKey) stop('This key does not match release.json, so copies in use would refuse the release.');
  return key;
}

/** The newest copy of a tool in the Android SDK. */
function androidTool(name) {
  const root = path.join(process.env.ANDROID_HOME ?? stop('ANDROID_HOME does not say where the Android SDK is.'), 'build-tools');
  const newest = fs.readdirSync(root).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop();
  return path.join(root, newest, name);
}

/** Android only updates to a higher number: 1.2.3 is 1002003. */
const androidNumber = (v) => v.split('.').reduce((n, part) => n * 1000 + Number(part), 0);

/** Builds the Android app. What Gradle signs it with does not matter, because `sign` replaces it. */
function packAndroid() {
  const v = process.env.RELEASE_VERSION ?? version;
  fs.rmSync(OUT, { recursive: true, force: true });
  execFileSync('npm', ['run', 'android'], { stdio: 'inherit', env: { ...process.env, RELEASE_VERSION: v } });
  const apk = 'android/app/build/outputs/apk/release/app-release.apk';
  const about = read(androidTool('aapt2'), 'dump', 'badging', apk).split('\n')[0];
  if (!about.includes(`versionCode='${androidNumber(v)}'`) || !about.includes(`versionName='${v}'`)) stop(`The Android app should be ${v} (${androidNumber(v)}), but says: ${about}`);
  fs.mkdirSync(OUT, { recursive: true });
  fs.copyFileSync(apk, `${OUT}/CCXT-Harness-${v}-android.apk`);
}

/** Android installs an update only if the same key signed it, so an app signed with any other key must never go out. */
function signAndroid(apk) {
  const { ANDROID_KEYSTORE, ANDROID_KEYSTORE_PASSWORD } = process.env;
  if (!ANDROID_KEYSTORE || !config.androidCertificate) {
    fs.rmSync(apk);
    console.log('There is no Android signing key yet, so this release leaves Android out.');
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'android-key-'));
  try {
    fs.writeFileSync(`${dir}/key`, Buffer.from(ANDROID_KEYSTORE, 'base64'), { mode: 0o600 });
    run(androidTool('apksigner'), 'sign', '--ks', `${dir}/key`, '--ks-pass', 'env:ANDROID_KEYSTORE_PASSWORD', apk);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  fs.rmSync(`${apk}.idsig`, { force: true });
  const signers = [...read(androidTool('apksigner'), 'verify', '--print-certs', apk).matchAll(/certificate SHA-256 digest: (\w+)/g)].map((m) => m[1]);
  if (!signers.length || signers.some((s) => s !== config.androidCertificate)) stop('This Android key does not match release.json, so phones in use would refuse the update.');
}

/** Builds the installers for the system this runs on. */
function pack() {
  const v = process.env.RELEASE_VERSION ?? version;
  const [args, ends] = {
    darwin: [['--mac', '--arm64'], ['mac-arm64.zip', 'mac-arm64.dmg']],
    win32: [['--win', '--x64'], ['win-x64.exe']],
    linux: [['--linux', '--x64'], ['linux-x64.deb', 'linux-x64.AppImage']],
  }[process.platform] ?? stop('Installers are built on a Mac, on Windows or on Linux.');
  fs.rmSync('release', { recursive: true, force: true });
  node('build.mjs');
  node('node_modules/electron-builder/cli.js', ...args, `-c.extraMetadata.version=${v}`);
  if (process.platform === 'darwin') run('codesign', '--verify', '--deep', '--strict', 'release/mac-arm64/CCXT Harness.app');
  fs.mkdirSync(OUT, { recursive: true });
  for (const end of ends) fs.copyFileSync(`release/CCXT-Harness-${v}-${end}`, `${OUT}/CCXT-Harness-${v}-${end}`);
}

/** Lists what is in the folder and signs the list. A copy installs nothing that is not on it. */
function sign(key) {
  const v = process.env.RELEASE_VERSION ?? version;
  const base = `https://github.com/${REPO}/releases`;
  const files = {};
  const apk = `${OUT}/CCXT-Harness-${v}-android.apk`;
  if (fs.existsSync(apk)) signAndroid(apk);
  for (const [system, end] of Object.entries(UPDATES)) {
    const name = `CCXT-Harness-${v}-${end}`;
    if (!fs.existsSync(`${OUT}/${name}`)) {
      console.log(`There is no ${name}, so copies on ${system} will not update to this version.`);
      continue;
    }
    const bytes = fs.readFileSync(`${OUT}/${name}`);
    files[system] = { url: `${base}/download/harness-v${v}/${name}`, sha256: sha256(bytes), size: bytes.length };
  }
  if (!Object.keys(files).length) stop(`There is nothing to release in ${OUT}`);
  for (const [end, name] of Object.entries(INSTALLERS)) if (fs.existsSync(`${OUT}/CCXT-Harness-${v}-${end}`)) fs.copyFileSync(`${OUT}/CCXT-Harness-${v}-${end}`, `${OUT}/${name}`);
  const manifest = JSON.stringify({ version: v, date: new Date().toISOString(), notes, page: `${base}/tag/harness-v${v}`, commit: read('git', 'rev-parse', 'HEAD'), files });
  fs.writeFileSync(`${OUT}/latest.json`, `${JSON.stringify({ manifest, signature: crypto.sign(null, Buffer.from(manifest), key).toString('base64') }, null, 2)}\n`);
  console.log(`\nVersion ${v} is ready in ${OUT}. Nothing is published. To send it to everyone: npm run release -- publish`);
}

if (what === 'key') {
  if (fs.existsSync(KEY)) stop(`There is a key already: ${KEY}. Copies in use only trust that one.`);
  if (config.publicKey) stop('release.json already names a key. Copy the matching private key to this computer instead of making a new one.');
  fs.mkdirSync(path.dirname(KEY), { recursive: true, mode: 0o700 });
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(KEY, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  fs.writeFileSync('release.json', `${JSON.stringify({ ...config, publicKey: publicHalf(privateKey) }, null, 2)}\n`);
  console.log(`The key is in ${KEY}. Keep a copy somewhere safe: without it nobody can update the copies in use, and whoever has it can.`);
} else if (what === 'next') {
  // The version in package.json, or one more than the newest release if that is already out.
  const res = await fetch(config.feed);
  if (!res.ok && res.status !== 404) stop(`The update channel answered ${res.status}`);
  const out = res.ok ? JSON.parse((await res.json()).manifest).version : '0.0.0';
  const newer = (a, b) => a.split('.').map(Number).reduce((r, n, i) => r || n - Number(b.split('.')[i]), 0) > 0;
  const wanted = notes?.trim();
  if (wanted && !/^\d+\.\d+\.\d+$/.test(wanted)) stop('Write the version like 0.3.0');
  if (wanted && !newer(wanted, out)) stop(`Version ${out} is out already, so ${wanted} would reach nobody.`);
  const [a, b, c] = out.split('.').map(Number);
  console.log(wanted || (newer(version, out) ? version : `${a}.${b}.${c + 1}`));
} else if (what === 'pack') {
  pack();
} else if (what === 'pack-android') {
  packAndroid();
} else if (what === 'sign') {
  if (!notes) stop('Say what changed: npm run release -- sign "What changed"');
  sign(signingKey());
} else if (what === 'build') {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') stop('Build releases on an Apple silicon Mac, or with the GitHub workflow "Harness release".');
  if (!notes) stop('Say what changed: npm run release -- build "What changed"');
  const key = signingKey();
  if (read('git', 'status', '--porcelain', '--untracked-files=no', '.')) stop('Commit your changes first, so that the release can be traced to its code.');
  npm('run', 'typecheck');
  npm('test');
  pack();
  sign(key);
} else if (what === 'publish') {
  const m = JSON.parse(JSON.parse(fs.readFileSync(`${OUT}/latest.json`, 'utf8')).manifest);
  const tag = `harness-v${m.version}`;
  const files = fs.readdirSync(OUT).filter((f) => f.startsWith(`CCXT-Harness-${m.version}-`)).map((f) => `${OUT}/${f}`);
  // Marked as pre-releases, so that they never show as the latest release of CCXT itself.
  if (exists(tag)) run('gh', 'release', 'upload', tag, ...files, '-R', REPO, '--clobber'); // an earlier try stopped halfway
  else run('gh', 'release', 'create', tag, ...files, '-R', REPO, '--prerelease', '--target', m.commit, '--title', `CCXT Harness ${m.version}`, '--notes', m.notes);
  for (const file of Object.values(m.files)) {
    const got = Buffer.from(await (await fetch(file.url)).arrayBuffer());
    if (sha256(got) !== file.sha256) stop(`${file.url} is not the file that was signed. The update channel was not changed.`);
  }
  if (!exists(CHANNEL)) run('gh', 'release', 'create', CHANNEL, '-R', REPO, '--prerelease', '--target', m.commit, '--title', 'CCXT Harness: newest version', '--notes', 'Installers for the newest version. The app also reads its updates from here. Do not delete this release.');
  const installers = Object.values(INSTALLERS).map((f) => `${OUT}/${f}`).filter((f) => fs.existsSync(f));
  run('gh', 'release', 'upload', CHANNEL, ...installers, '-R', REPO, '--clobber');
  run('gh', 'release', 'upload', CHANNEL, `${OUT}/latest.json`, '-R', REPO, '--clobber'); // the feed goes last, once everything it points to is there
  console.log(`\nVersion ${m.version} is out. Installers to share: https://github.com/${REPO}/releases/tag/${CHANNEL}`);
} else {
  stop('Use: npm run release -- key | build "What changed" | publish');
}
