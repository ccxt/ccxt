import type { PanelAccess, PanelSpec } from './types';

/** Nothing gets out until the user approves a site. */
export const PANEL_ACCESS: PanelAccess = { mode: 'sites', sites: [] };

/** This computer and the home network. Panels never reach them, whatever the user allows: routers and local programs trust whoever is inside. */
export const isInside = (host: string) => /^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.') || /\.(localhost|local|internal|intranet|lan|home|corp|home\.arpa)$/.test(host);

/** The name a site is allowed under. It covers every address below it, so an ending that strangers share is refused. */
export function siteOf(text: string): string {
  const raw = text.trim().replace(/^\*\./, '');
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error(`"${raw.slice(0, 80)}" is not a website. Write it like youtube.com`);
  }
  const host = u.hostname.replace(/\.$/, '').replace(/^www\./, '');
  if (u.protocol !== 'https:' && u.protocol !== 'wss:') throw new Error('Panels can only reach encrypted (https) sites');
  if (isInside(host)) throw new Error('Panels cannot reach this computer, your home network or bare IP addresses');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) throw new Error(`"${raw.slice(0, 80)}" is not a website. Write it like youtube.com`);
  if (/^(com?|org|net|gov|ac|edu|gob|or|ne|go)\.[a-z]{2}$/.test(host)) throw new Error(`${host} is shared by many sites. Name one of them`);
  return host;
}

export const covers = (site: string, host: string) => host === site || host.endsWith(`.${site}`);

export interface Reach {
  all: boolean;
  sites: string[];
}
/** What one panel can reach: the sites it asked for, as far as the user allows them. */
export function reach(access: PanelAccess | undefined, panel: Pick<PanelSpec, 'sites'> | undefined): Reach {
  const { mode, sites } = access ?? PANEL_ACCESS;
  if (mode === 'all') return { all: true, sites: [] };
  return { all: false, sites: mode === 'off' ? [] : (panel?.sites ?? []).filter((s) => sites.some((allowed) => covers(allowed, s))) };
}
export const isOpen = (r: Reach) => r.all || r.sites.length > 0;
