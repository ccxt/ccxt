// Makes a release that installed copies pick up by themselves.
//   npm run release -- key                     once: makes the release key on this computer and puts its public half in release.json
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
const INSTALLER = 'CCXT-Harness-Apple-silicon.dmg';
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

if (what === 'key') {
  if (fs.existsSync(KEY)) stop(`There is a key already: ${KEY}. Copies in use only trust that one.`);
  if (config.publicKey) stop('release.json already names a key. Copy the matching private key to this computer instead of making a new one.');
  fs.mkdirSync(path.dirname(KEY), { recursive: true, mode: 0o700 });
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(KEY, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  fs.writeFileSync('release.json', `${JSON.stringify({ ...config, publicKey: publicHalf(privateKey) }, null, 2)}\n`);
  console.log(`The key is in ${KEY}. Keep a copy somewhere safe: without it nobody can update the copies in use, and whoever has it can.`);
} else if (what === 'build') {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') stop('Build releases on an Apple silicon Mac.');
  if (!notes) stop('Say what changed: npm run release -- build "What changed"');
  if (!fs.existsSync(KEY)) stop(`The release key is not at ${KEY}`);
  const key = crypto.createPrivateKey(fs.readFileSync(KEY));
  if (publicHalf(key) !== config.publicKey) stop('This key does not match release.json, so copies in use would refuse the release.');
  if (read('git', 'status', '--porcelain', '--untracked-files=no', '.')) stop('Commit your changes first, so that the release can be traced to its code.');
  run('npm', 'run', 'typecheck');
  run('npm', 'test');
  fs.rmSync('release', { recursive: true, force: true });
  run('npm', 'run', 'dist', '--', '--mac', '--arm64');
  run('codesign', '--verify', '--deep', '--strict', 'release/mac-arm64/CCXT Harness.app');
  fs.mkdirSync(OUT, { recursive: true });
  const [zip, dmg] = ['zip', 'dmg'].map((ext) => `CCXT-Harness-${version}-mac-arm64.${ext}`);
  for (const f of [zip, dmg]) fs.copyFileSync(`release/${f}`, `${OUT}/${f}`);
  fs.copyFileSync(`release/${dmg}`, `${OUT}/${INSTALLER}`);
  const bytes = fs.readFileSync(`${OUT}/${zip}`);
  const base = `https://github.com/${REPO}/releases`;
  const manifest = JSON.stringify({
    version, date: new Date().toISOString(), notes, page: `${base}/tag/harness-v${version}`, commit: read('git', 'rev-parse', 'HEAD'),
    files: { 'darwin-arm64': { url: `${base}/download/harness-v${version}/${zip}`, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), size: bytes.length } },
  });
  fs.writeFileSync(`${OUT}/latest.json`, `${JSON.stringify({ manifest, signature: crypto.sign(null, Buffer.from(manifest), key).toString('base64') }, null, 2)}\n`);
  console.log(`\nVersion ${version} is ready in ${OUT}. Nothing is published. To send it to everyone: npm run release -- publish`);
} else if (what === 'publish') {
  const m = JSON.parse(JSON.parse(fs.readFileSync(`${OUT}/latest.json`, 'utf8')).manifest);
  if (m.version !== version) stop(`The build in ${OUT} is ${m.version}, and package.json says ${version}. Build again.`);
  const [zip, dmg] = ['zip', 'dmg'].map((ext) => `${OUT}/CCXT-Harness-${m.version}-mac-arm64.${ext}`);
  // Marked as pre-releases, so that they never show as the latest release of CCXT itself.
  run('gh', 'release', 'create', `harness-v${m.version}`, zip, dmg, '-R', REPO, '--prerelease', '--target', m.commit, '--title', `CCXT Harness ${m.version}`, '--notes', m.notes);
  const file = m.files['darwin-arm64'];
  const got = Buffer.from(await (await fetch(file.url)).arrayBuffer());
  if (crypto.createHash('sha256').update(got).digest('hex') !== file.sha256) stop('The uploaded file is not the one that was signed. The update channel was not changed.');
  let channel = true;
  try {
    execFileSync('gh', ['release', 'view', CHANNEL, '-R', REPO], { stdio: 'ignore' });
  } catch {
    channel = false;
  }
  if (!channel) run('gh', 'release', 'create', CHANNEL, '-R', REPO, '--prerelease', '--target', m.commit, '--title', 'CCXT Harness: newest version', '--notes', 'The app reads its updates from here. Do not delete this release.');
  run('gh', 'release', 'upload', CHANNEL, `${OUT}/${INSTALLER}`, `${OUT}/latest.json`, '-R', REPO, '--clobber'); // the feed goes last, once everything it points to is there
  console.log(`\nVersion ${m.version} is out. Installer to share: https://github.com/${REPO}/releases/download/${CHANNEL}/${INSTALLER}`);
} else {
  stop('Use: npm run release -- key | build "What changed" | publish');
}
