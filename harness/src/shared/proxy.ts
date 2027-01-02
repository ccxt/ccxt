import type { ProxyConfig, Settings } from './types';

/** Reads what proxy sellers hand out: http://user:password@host:port, host:port, or host:port:user:password. */
export function parseProxy(text: string): { url: string; user?: string; password?: string } {
  const raw = text.trim();
  const four = /^(?:(https?):\/\/)?([^\s:/@]+):(\d+):([^\s:]+):(\S+)$/i.exec(raw);
  if (four) return { url: checked(`${four[1] ?? 'http'}://${four[2]}:${four[3]}`), user: four[4], password: four[5] };
  if (/^socks/i.test(raw)) throw new Error('This app uses HTTP and HTTPS proxies. SOCKS is not supported.');
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
  } catch {
    throw new Error('Write the address as http://host:port');
  }
  return { url: checked(raw.includes('://') ? raw : `http://${raw}`), ...(u.username && { user: decodeURIComponent(u.username) }), ...(u.password && { password: decodeURIComponent(u.password) }) };
}

function checked(text: string) {
  const u = new URL(text);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('This app uses HTTP and HTTPS proxies');
  const port = /:(\d+)\/?$/.exec(text.replace(/[?#].*$/, ''))?.[1];
  if (!u.hostname || !port || !(Number(port) > 0)) throw new Error('Add the port, as in http://host:8080');
  if (u.pathname !== '/' || u.search || u.hash) throw new Error('The address of a proxy has no path. Write it as http://host:port');
  return `${u.protocol}//${u.hostname}:${port}`;
}

/** What still goes through a proxy, in words. It cannot be removed until this is empty. */
export function proxyUses(settings: Settings, id: string): string[] {
  return [
    ...(settings.exchangeProxy === id ? ['exchanges'] : []),
    ...(settings.otherProxy === id ? ['everything else'] : []),
    ...settings.accounts.filter((a) => a.proxy === id).map((a) => a.name),
  ];
}

export const proxyLabel = (p: ProxyConfig) => p.url.replace(/^http:\/\//, '');
