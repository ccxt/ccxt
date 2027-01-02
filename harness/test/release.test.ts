import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { Usage } from '../src/engine/usage';
import { readFeed, Updates } from '../src/main/updates';
import { newer } from '../src/shared/release';
import type { UsageSettings } from '../src/shared/types';

const pair = () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  return { sign: (manifest: string) => JSON.stringify({ manifest, signature: crypto.sign(null, Buffer.from(manifest), privateKey).toString('base64') }), key: publicKey.export({ format: 'der', type: 'spki' }).toString('base64') };
};

test('versions compare as numbers and never go back', () => {
  assert.ok(newer('0.10.0', '0.9.9') && newer('1.0.0', '0.99.99'));
  assert.ok(!newer('0.1.0', '0.1.0') && !newer('0.1.9', '0.2.0'));
});

test('an update is read only when the release key signed it', () => {
  const [ours, other] = [pair(), pair()];
  const manifest = JSON.stringify({ version: '1.2.3', files: {} });
  assert.equal(readFeed(ours.sign(manifest), ours.key).version, '1.2.3');
  assert.throws(() => readFeed(other.sign(manifest), ours.key), /right key/);
  assert.throws(() => readFeed(ours.sign(manifest).replace('1.2.3', '9.9.9'), ours.key), /right key/);
  assert.throws(() => readFeed(JSON.stringify({ manifest }), ours.key), /right key/);
  assert.throws(() => readFeed(ours.sign(JSON.stringify({ version: '../../x' })), ours.key), /version/);
});

test('nothing is counted before a yes, once a day after it, and a no forgets the number', async () => {
  const got: any[] = [];
  let ok = true;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d)).on('end', () => {
      if (ok) got.push(JSON.parse(body));
      res.writeHead(ok ? 200 : 500).end('{}');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  let saved: UsageSettings | undefined;
  const usage = new Usage({ url: `http://127.0.0.1:${(server.address() as any).port}`, key: 'k' }, '1.2.3', () => saved, (n) => (saved = n));
  await usage.ping();
  await usage.choose(false);
  assert.deepEqual([got, saved], [[], { allowed: false }]);
  ok = false;
  await usage.choose(true);
  assert.equal(saved!.last, undefined, 'a failed count is tried again');
  ok = true;
  await usage.ping();
  await usage.ping();
  assert.deepEqual(got.map((g) => g.event), ['app installed', 'app used']);
  assert.deepEqual(Object.keys(got[1].properties).sort(), ['$geoip_disable', '$ip', '$process_person_profile', 'chip', 'system', 'version']);
  assert.equal(got[1].distinct_id, saved!.id);
  saved = { ...saved!, last: '2020-01-01' };
  await usage.ping();
  assert.equal(got.length, 3);
  await usage.choose(false);
  assert.deepEqual(saved, { allowed: false });
  usage.close();
  server.close();
});

test('on Linux only the AppImage that holds this program is replaced', { skip: process.platform !== 'linux' }, () => {
  const before = { APPIMAGE: process.env.APPIMAGE, APPDIR: process.env.APPDIR };
  const target = (APPDIR: string) => {
    Object.assign(process.env, { APPIMAGE: '/home/someone/App.AppImage', APPDIR });
    return (new Updates({ config: { feed: '', publicKey: '', usage: null }, version: '1.0.0', dir: '/nowhere', packaged: true, changed() {} }) as any).target;
  };
  try {
    assert.equal(target('/tmp/.mount_Terminal'), undefined, 'started from a terminal that is an AppImage itself');
    assert.equal(target(path.dirname(process.execPath)), '/home/someone/App.AppImage');
  } finally {
    for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});
