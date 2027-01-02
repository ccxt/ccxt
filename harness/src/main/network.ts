import { randomUUID } from 'node:crypto';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { covers, isInside, reach, type Reach } from '../shared/access';
import type { PanelAccess, PanelSpec } from '../shared/types';

const inside = new net.BlockList();
for (const [address, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) inside.addSubnet(address, bits, 'ipv4');
for (const [address, bits] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) inside.addSubnet(address, bits, 'ipv6');
export const isInsideAddress = (address: string) => inside.check(address, net.isIPv6(address) ? 'ipv6' : 'ipv4');

/** Looks a name up and leaves out answers that point into the home network, so a site cannot aim a panel at it. */
const lookup: net.LookupFunction = (host, options, done) => {
  dns.lookup(host, { ...options, all: true }, (error, list) => {
    const good = error ? [] : (list as dns.LookupAddress[]).filter((a) => !isInsideAddress(a.address));
    if (!good.length) return done(error ?? Object.assign(new Error('This address is on the home network'), { code: 'EACCES' }), '', 4);
    if (options.all) (done as any)(null, good);
    else done(null, good[0].address, good[0].family);
  });
};

type Request = { url: string; resourceType: string; initiatorOrigin?: string };

/**
 * The only way from a panel to the internet. The window has no connection of its own: it can only ask this gate, on this
 * computer, and the gate opens only for addresses that `allows` has just let through. So a path that the browser does
 * not report, such as WebRTC or connecting ahead, finds the gate closed.
 */
export class PanelNetwork {
  readonly user = 'panel';
  readonly password = randomUUID();
  port = 0;
  private passed = new Set<string>();
  private open = new Set<Duplex>();
  private server = http.createServer((_, res) => res.writeHead(403).end());

  constructor(private host: { access(): PanelAccess | undefined; panels(): PanelSpec[]; upstream(): string | undefined }) {
    this.server.on('connect', (req, socket) => this.connect(req, socket));
    this.server.on('clientError', (_, socket) => socket.destroy());
  }

  async start() {
    await new Promise<void>((resolve, reject) => this.server.once('error', reject).listen(0, '127.0.0.1', resolve));
    this.port = (this.server.address() as net.AddressInfo).port;
  }

  /** After a change of the rules, nothing that was open under the old ones goes on. */
  reset() {
    this.passed.clear();
    for (const s of this.open) s.destroy();
    this.open.clear();
  }

  reach(id: string): Reach {
    return reach(this.host.access(), this.host.panels().find((p) => p.id === id));
  }

  /** Decides on one request of the window. */
  allows(r: Request): boolean {
    let u: URL;
    try {
      u = new URL(r.url);
    } catch {
      return false;
    }
    if ((u.protocol !== 'https:' && u.protocol !== 'wss:') || r.resourceType === 'mainFrame' || isInside(u.hostname)) return false;
    const { mode, sites } = this.host.access() ?? { mode: 'sites', sites: [] };
    if (mode === 'off') return false;
    const from = r.initiatorOrigin ?? '';
    // An allowed site loads what it needs, as in a browser: a video player gets its video from other addresses. Whatever a
    // panel starts itself counts as the panel's, also a redirect and also the address of a frame deeper inside the site.
    const ok = from.startsWith('https://') ? mode === 'all' || sites.length > 0
      : mode === 'all' || (from.startsWith('panel://') ? this.reach(from.slice(8)).sites : sites).some((s) => covers(s, u.hostname));
    if (ok) this.passed.add(`${u.hostname}:${u.port || 443}`);
    return ok;
  }

  private connect(req: http.IncomingMessage, socket: Duplex) {
    socket.on('error', () => socket.destroy());
    const refuse = (status: string, more = '') => void socket.end(`HTTP/1.1 ${status}\r\n${more}content-length: 0\r\n\r\n`);
    if (req.headers['proxy-authorization'] !== `Basic ${Buffer.from(`${this.user}:${this.password}`).toString('base64')}`) return refuse('407 Proxy Authentication Required', 'proxy-authenticate: Basic realm="panels"\r\n');
    const to = req.url ?? '';
    if (!this.passed.has(to)) return refuse('403 Forbidden');
    const join = (far: Duplex) => {
      if (socket.destroyed || !this.passed.has(to)) return void (far.destroy(), socket.destroy());
      for (const [a, b] of [[socket, far], [far, socket]]) {
        this.open.add(a);
        a.on('error', () => a.destroy());
        a.on('close', () => { this.open.delete(a); b.destroy(); });
        a.pipe(b);
      }
      socket.resume();
    };
    const answer = (far: Duplex, head?: Buffer) => {
      socket.write('HTTP/1.1 200 Connection established\r\n\r\n');
      if (head?.length) socket.write(head);
      join(far);
    };
    let upstream: string | undefined;
    try {
      upstream = this.host.upstream();
    } catch {
      return refuse('502 Bad Gateway'); // the chosen proxy is missing, and going around it would show the user's own address
    }
    if (upstream) {
      const p = new URL(upstream);
      const login = p.username ? { 'proxy-authorization': `Basic ${Buffer.from(`${decodeURIComponent(p.username)}:${decodeURIComponent(p.password)}`).toString('base64')}` } : {};
      const ask = (p.protocol === 'https:' ? https : http).request({ host: p.hostname.replace(/^\[|\]$/g, ''), port: p.port || (p.protocol === 'https:' ? 443 : 80), method: 'CONNECT', path: to, headers: { host: to, ...login }, timeout: 20_000, agent: false });
      ask.on('connect', (res, far, head) => (res.statusCode === 200 ? answer(far, head) : (far.destroy(), refuse('502 Bad Gateway'))));
      ask.on('response', (res) => { res.destroy(); refuse('502 Bad Gateway'); });
      ask.on('timeout', () => ask.destroy(new Error('timeout')));
      ask.on('error', () => refuse('502 Bad Gateway'));
      socket.on('close', () => ask.destroy());
      return void ask.end();
    }
    const at = to.lastIndexOf(':');
    const far = net.connect({ host: to.slice(0, at), port: Number(to.slice(at + 1)), lookup, timeout: 20_000 });
    const failed = () => { far.destroy(); refuse('502 Bad Gateway'); };
    far.once('error', failed).once('timeout', failed);
    far.once('connect', () => {
      far.setTimeout(0).off('error', failed).off('timeout', failed);
      answer(far);
    });
  }
}
