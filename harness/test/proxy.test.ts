import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
// @ts-expect-error The package has no types.
import { WebSocketServer } from 'ws';
import { Engine } from '../src/engine/engine';
import { Markets, rerouted } from '../src/engine/markets';
import { accountProxy, ccxtRoute, isLocal, proxyUrl, routeRequests } from '../src/engine/proxy';
import { parseProxy } from '../src/shared/proxy';
import { proxyServer } from './proxy-server';

const LOGIN = 'me@home:p@ss:wörd/1';
const target = http.createServer((_, res) => void res.setHeader('content-type', 'application/json').end('{"code":"0"}'));
const streams = new WebSocketServer({ server: target });
let port = 0;
before(async () => {
  await new Promise<void>((r) => target.listen(0, '127.0.0.1', r));
  port = (target.address() as AddressInfo).port;
});
after(() => { routeRequests(undefined); streams.close(); target.close(); target.closeAllConnections(); });

const settings = (url: string) => ({ proxies: [{ id: 'a', name: 'A', url, user: 'me@home' }], accounts: [], exchangeProxy: 'a' }) as any;
const secrets = { 'proxy:a': { password: 'p@ss:wörd/1' } };

test('proxy addresses as people paste them', () => {
  assert.deepEqual(parseProxy(' http://bob:p%40ss@10.0.0.1:8080/ '), { url: 'http://10.0.0.1:8080', user: 'bob', password: 'p@ss' });
  assert.deepEqual(parseProxy('proxy.example.com:3128'), { url: 'http://proxy.example.com:3128' });
  assert.deepEqual(parseProxy('1.2.3.4:8000:bob:pa:ss'), { url: 'http://1.2.3.4:8000', user: 'bob', password: 'pa:ss' });
  assert.equal(parseProxy('https://proxy.example.com:443').url, 'https://proxy.example.com:443');
  assert.equal(parseProxy('http://host:80').url, 'http://host:80');
  for (const bad of ['proxy.example.com', 'http://host', 'ftp://host:21', 'http://host:80/path', '']) assert.throws(() => parseProxy(bad), Error, bad);
  assert.throws(() => parseProxy('socks5://host:1080'), /SOCKS/);
});
test('local addresses stay direct', () => {
  for (const h of ['localhost', '127.0.0.1', '[::1]', '192.168.1.4', '10.1.2.3', '172.16.0.1', 'nas.local']) assert.ok(isLocal(h), h);
  for (const h of ['api.openai.com', '172.32.0.1', '8.8.8.8', '10.evil.com', 'localhost.evil.com']) assert.ok(!isLocal(h), h);
});
test('an account can use its own proxy, the common one or none', () => {
  const s = settings('http://h:1');
  assert.equal(accountProxy(s, {} as any), 'a');
  assert.equal(accountProxy(s, { proxy: 'none' } as any), undefined);
  assert.equal(accountProxy(s, { proxy: 'b' } as any), 'b');
  assert.throws(() => proxyUrl(s, {}, 'b'), /no longer exists/);
});
test('plain requests use the proxy, log in, and fail when it is gone', async () => {
  const proxy = await proxyServer(LOGIN, port);
  const url = `http://127.0.0.1:${proxy.port}`;
  routeRequests(proxyUrl(settings(url), secrets, 'a'));
  assert.deepEqual(await (await fetch('http://news.example/')).json(), { code: '0' });
  assert.equal(proxy.seen.length, 1);
  assert.match(proxy.seen[0], /^news\.example/);
  await (await fetch(`http://127.0.0.1:${port}/`)).text();
  assert.equal(proxy.seen.length, 1, 'a local address went through the proxy');
  await proxy.close();
  await assert.rejects(fetch('http://news.example/'));
  routeRequests(undefined);
});
test('CCXT requests and streams use the proxy, and move when it changes', async () => {
  const [one, two] = [await proxyServer(LOGIN, port), await proxyServer(undefined, port)];
  const ex = Markets.create('okx', ccxtRoute(proxyUrl(settings(`http://127.0.0.1:${one.port}`), secrets, 'a')));
  const both = async () => {
    await ex.fetch('http://rest.example/', 'GET');
    await ex.loadHttpProxyAgent(); // only plain ws:// needs this
    const client = ex.client('ws://stream.example/');
    await client.connect();
    await ex.fetch('http://rest.example/', 'GET');
  };
  try {
    await both();
    assert.ok(one.seen.some((h) => h.startsWith('rest.example')) && one.seen.some((h) => h.startsWith('stream.example')), one.seen.join());
    const count = one.seen.length;
    await rerouted(ex, ccxtRoute(`http://127.0.0.1:${two.port}/`));
    await both();
    assert.equal(one.seen.length, count);
    assert.ok(two.seen.some((h) => h.startsWith('stream.example')), two.seen.join());
    // A wrong password must show as an error that does not repeat the password.
    await rerouted(ex, ccxtRoute(`http://me:wrong-password@127.0.0.1:${one.port}/`));
    await assert.rejects(ex.fetch('http://rest.example/', 'GET'), (e: Error) => !/wrong-password/.test(e.message + (e as any).cause?.message));
  } finally {
    await ex.close();
    await Promise.all([one.close(), two.close()]);
  }
});
test('the engine keeps the password out of the settings, and a proxy in use cannot be removed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-proxy-'));
  const engine = new Engine(dir, {}, 'playbooks', () => {});
  const proxy = await proxyServer(LOGIN, port);
  try {
    await engine.rpc.saveProxy({ proxy: { id: 'a', name: '', url: `http://127.0.0.1:${proxy.port}`, user: 'me@home' }, secrets: { password: 'p@ss:wörd/1' } });
    await assert.rejects(async () => engine.rpc.saveProxy({ proxy: { id: 'b', name: 'B', url: `http://127.0.0.1:${proxy.port}`, user: 'me' }, secrets: { password: 'no' } }), /does not accept/);
    await assert.rejects(async () => engine.rpc.saveProxy({ proxy: { id: 'b', name: 'B', url: 'http://127.0.0.1:9' } }), /could not be reached/);
    await engine.rpc.useProxy({ exchanges: 'a', other: 'a' });
    assert.deepEqual(await (await fetch('http://ai.example/')).json(), { code: '0' });
    assert.ok(!JSON.stringify(engine.settings).includes('rd/1') && !fs.readFileSync(path.join(dir, 'settings.json'), 'utf8').includes('rd/1'));
    assert.throws(() => engine.rpc.removeProxy({ id: 'a' }), /exchanges, everything else/);
    await assert.rejects(async () => engine.rpc.useProxy({ other: 'nope' }), /does not exist/);
    await engine.rpc.useProxy({ exchanges: null, other: null });
    await engine.rpc.removeProxy({ id: 'a' });
    assert.deepEqual(engine.settings.proxies, []);
  } finally {
    await engine.close();
    await proxy.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
