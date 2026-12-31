import assert from 'node:assert/strict';
import http from 'node:http';
import { after, test } from 'node:test';
import { PanelNetwork, isInsideAddress } from '../src/main/network';
import { panelCsp } from '../src/main/panel';
import { reach, siteOf } from '../src/shared/access';
import type { PanelAccess, PanelSpec } from '../src/shared/types';

const stop: (() => void)[] = [];
after(() => stop.forEach((s) => s()));

test('a site is read from what people paste, and endings shared by strangers or home addresses are refused', () => {
  for (const [text, site] of [['youtube.com', 'youtube.com'], ['https://www.YouTube.com/watch?v=1', 'youtube.com'], ['*.tradingview.com', 'tradingview.com'], [' player.vimeo.com ', 'player.vimeo.com'], ['wss://ws.kraken.com', 'ws.kraken.com']]) assert.equal(siteOf(text), site);
  for (const text of ['', 'com', '*', 'co.uk', 'localhost', 'router.local', 'http://youtube.com', '127.0.0.1', '2130706433', '0x7f.1', '[::1]', 'https://192.168.1.1/x', 'ftp://a.com', "a.com' *", 'a.com; script-src *']) assert.throws(() => siteOf(text), Error, text);
  assert.equal(siteOf('уoutube.com'), 'xn--outube-vrf.com', 'a look-alike name shows what it is');
});

test('a panel reaches only sites that it asked for and the user allows', () => {
  const panel = { sites: ['youtube.com', 'ws.kraken.com', 'evil.com'] };
  const access: PanelAccess = { mode: 'sites', sites: ['youtube.com', 'kraken.com', 'other.com'] };
  assert.deepEqual(reach(access, panel).sites, ['youtube.com', 'ws.kraken.com']);
  assert.deepEqual(reach({ ...access, mode: 'off' }, panel), { all: false, sites: [] });
  assert.deepEqual(reach(undefined, panel).sites, []);
  assert.deepEqual(reach({ mode: 'sites', sites: ['m.youtube.com'] }, panel).sites, [], 'one part of a site is not the whole site');
  assert.equal(reach({ ...access, mode: 'all' }, {}).all, true);
  assert.match(panelCsp(reach(access, {})), /connect-src 'none'/);
  assert.match(panelCsp(reach(access, panel)), /frame-src https:\/\/youtube\.com https:\/\/\*\.youtube\.com/);
  assert.doesNotMatch(panelCsp(reach(access, panel)), /evil|other/);
});

const setUp = async (access: PanelAccess, upstream?: string) => {
  const state = { access };
  const panels = [{ id: 'p1', title: '', html: '', version: 1, sites: ['youtube.com'] }, { id: 'p2', title: '', html: '', version: 1 }] as PanelSpec[];
  const gate = new PanelNetwork({ access: () => state.access, panels: () => panels, upstream: () => upstream });
  await gate.start();
  stop.push(() => (gate as any).server.close());
  const connect = (to: string, password: string = gate.password) => new Promise<number>((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: gate.port, method: 'CONNECT', path: to, headers: { 'proxy-authorization': `Basic ${Buffer.from(`panel:${password}`).toString('base64')}` }, agent: false });
    req.on('connect', (res, socket) => { stop.push(() => socket.destroy()); resolve(res.statusCode!); }).on('response', (res) => { res.resume(); resolve(res.statusCode!); }).on('error', reject).end();
  });
  return { gate, state, connect };
};

test('each request is judged by who started it', async () => {
  const { gate, state } = await setUp({ mode: 'sites', sites: ['youtube.com'] });
  const from = (initiatorOrigin: string | undefined, url: string, resourceType = 'xhr') => gate.allows({ url, resourceType, initiatorOrigin });
  assert.equal(from('panel://p1', 'https://www.youtube.com/embed/x', 'subFrame'), true);
  assert.equal(from('panel://p1', 'https://notyoutube.com/'), false);
  assert.equal(from('panel://p1', 'https://youtube.com.evil.com/'), false);
  assert.equal(from('panel://p1', 'http://youtube.com/'), false);
  assert.equal(from('panel://p2', 'https://youtube.com/'), false, 'this panel never asked for it');
  assert.equal(from('https://www.youtube.com', 'https://rr1.googlevideo.com/videoplayback'), true, 'the player gets its video');
  assert.equal(from('https://www.youtube.com', 'https://192.168.1.1/'), false);
  assert.equal(from('null', 'https://evil.com/'), false);
  assert.equal(from(undefined, 'https://evil.com/'), false);
  assert.equal(from('panel://p1', 'https://youtube.com/', 'mainFrame'), false);
  state.access = { mode: 'all', sites: [] };
  assert.equal(from('panel://p2', 'https://evil.com/'), true);
  for (const url of ['https://localhost/', 'https://127.0.0.1/', 'https://[::1]/', 'https://nas.local/', 'https://2130706433/']) assert.equal(from('panel://p2', url), false, url);
  state.access = { mode: 'off', sites: ['youtube.com'] };
  assert.equal(from('https://www.youtube.com', 'https://rr1.googlevideo.com/'), false);
});

test('the gate opens only for what was just let through, uses the proxy of the user, and closes when the rules change', async () => {
  const seen: string[] = [];
  const far = http.createServer().on('connect', (req, socket) => { seen.push(`${req.url} ${req.headers['proxy-authorization']}`); socket.write('HTTP/1.1 200 OK\r\n\r\n'); socket.on('error', () => {}); stop.push(() => socket.destroy()); });
  await new Promise<void>((r) => far.listen(0, '127.0.0.1', r));
  stop.push(() => far.close());
  const { gate, connect } = await setUp({ mode: 'sites', sites: ['youtube.com'] }, `http://me:secret@127.0.0.1:${(far.address() as any).port}`);
  assert.equal(await connect('youtube.com:443'), 403, 'nobody asked yet');
  gate.allows({ url: 'https://youtube.com/', resourceType: 'subFrame', initiatorOrigin: 'panel://p1' });
  assert.equal(await connect('youtube.com:443', 'wrong'), 407, 'other programs on this computer cannot use it');
  assert.equal(await connect('youtube.com:443'), 200);
  assert.deepEqual(seen, [`youtube.com:443 Basic ${Buffer.from('me:secret').toString('base64')}`]);
  assert.equal(await connect('youtube.com:22'), 403);
  assert.ok((gate as any).open.size);
  gate.reset();
  assert.equal((gate as any).open.size, 0);
  assert.equal(await connect('youtube.com:443'), 403);
});

test('addresses of this computer and the home network are recognised', () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.0.10', '169.254.169.254', '100.100.0.1', '0.0.0.0', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1']) assert.equal(isInsideAddress(a), true, a);
  for (const a of ['142.250.1.1', '2a00:1450::1']) assert.equal(isInsideAddress(a), false, a);
});
