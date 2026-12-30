import http from 'node:http';
import https from 'node:https';
import { Dispatcher, getGlobalDispatcher, ProxyAgent, setGlobalDispatcher } from 'undici';
import type { AccountConfig, Secrets, Settings } from '../shared/types';

/** The full address, with the password. A proxy that is chosen but missing is an error: connecting without it would show the user's own address. */
export function proxyUrl(settings: Settings, secrets: Secrets, id: string | undefined): string | undefined {
  if (!id) return undefined;
  const p = settings.proxies?.find((x) => x.id === id);
  if (!p) throw new Error('The proxy chosen for this connection no longer exists. Choose another in Settings, Proxies.');
  const u = new URL(p.url);
  if (p.user) u.username = encodeURIComponent(p.user);
  const password = secrets[`proxy:${id}`]?.password;
  if (password) u.password = encodeURIComponent(password);
  return u.href;
}

export const accountProxy = (settings: Settings, account: AccountConfig) => (account.proxy === 'none' ? undefined : account.proxy ?? settings.exchangeProxy);

export type Route = { httpsProxy?: string; wssProxy?: string };
/** CCXT caches one connection pool per address, for requests and streams alike, and each would push out the other. The slash keeps them apart. */
export const ccxtRoute = (url: string | undefined): Route => (url ? { httpsProxy: url, wssProxy: `${url.replace(/\/$/, '')}/?ws` } : { httpsProxy: undefined, wssProxy: undefined });

/** This computer and the home network are reached directly, or a local AI model would stop working. */
export function isLocal(host: string) {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || /\.(localhost|local)$/.test(h) || h === '::1' || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe80:/.test(h) || /^(127|10)\.\d+\.\d+\.\d+$/.test(h) || /^192\.168\.\d+\.\d+$/.test(h) || /^169\.254\.\d+\.\d+$/.test(h) || /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h);
}

/** Asks the proxy for one connection, because a wrong password otherwise only shows up as a slow timeout. */
export function checkProxy(url: string, to = 'github.com:443'): Promise<void> {
  const u = new URL(url);
  const login = u.username ? { 'proxy-authorization': `Basic ${Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64')}` } : {};
  return new Promise((resolve, reject) => {
    const req = (u.protocol === 'https:' ? https : http).request({ host: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || (u.protocol === 'https:' ? 443 : 80), method: 'CONNECT', path: to, headers: { host: to, ...login }, timeout: 15_000, agent: false });
    const answered = (res: http.IncomingMessage) => {
      res.socket.destroy();
      if (res.statusCode === 407) reject(new Error(u.username ? 'The proxy does not accept this user name or password.' : 'The proxy asks for a user name and password.'));
      else resolve(); // It may allow only some addresses, so another refusal says nothing about the exchanges.
    };
    req.on('connect', answered).on('response', answered);
    req.on('timeout', () => req.destroy(new Error('no answer in 15 seconds')));
    req.on('error', (e: NodeJS.ErrnoException) => reject(new Error(`The proxy could not be reached (${e.code ?? e.message}). Check the address and the port.`)));
    req.end();
  });
}

class Split extends Dispatcher {
  constructor(private proxy: ProxyAgent, private direct: Dispatcher) {
    super();
  }
  dispatch(options: Dispatcher.DispatchOptions, handler: Dispatcher.DispatchHandler) {
    return (isLocal(new URL(String(options.origin)).hostname) ? this.direct : this.proxy).dispatch(options, handler);
  }
  // Only the proxy side belongs to this object.
  close(...args: any[]): any {
    return (this.proxy.close as any)(...args);
  }
  destroy(...args: any[]): any {
    return (this.proxy.destroy as any)(...args);
  }
}

let direct: Dispatcher | undefined;
let current: Split | undefined;
let currentUrl: string | undefined;
/** Sends every plain request of this process (AI, news, connectors, Telegram, updates, counts) through a proxy. CCXT has its own connections. */
export function routeRequests(url: string | undefined) {
  if (url === currentUrl) return false;
  direct ??= getGlobalDispatcher();
  const old = current;
  current = url ? new Split(new ProxyAgent({ uri: url }), direct) : undefined;
  currentUrl = url;
  setGlobalDispatcher(current ?? direct);
  void old?.close().catch(() => {}); // answers that are still coming in may finish
  return true;
}

/** Fails instead of going direct when the chosen proxy is missing. */
export function routeOther(settings: Settings, secrets: Secrets) {
  let url: string | undefined;
  try {
    url = proxyUrl(settings, secrets, settings.otherProxy);
  } catch {
    url = 'http://127.0.0.1:9/';
  }
  return routeRequests(url);
}
