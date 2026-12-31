import { isOpen, type Reach } from '../shared/access';
import type { PanelSpec } from '../shared/types';

/** No network of any kind. The frame is also sandboxed without allow-same-origin, so it cannot reach the app around it. */
const SEALED = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'";

/** The same frame with a door for each site the user allowed. PanelNetwork checks every request again. */
export function panelCsp(r: Reach): string {
  if (!isOpen(r)) return SEALED;
  const web = r.all ? 'https:' : r.sites.map((s) => `https://${s} https://*.${s}`).join(' ');
  const live = r.all ? 'wss:' : r.sites.map((s) => `wss://${s} wss://*.${s}`).join(' ');
  return `default-src 'none'; script-src 'unsafe-inline' ${web}; style-src 'unsafe-inline' ${web}; img-src data: blob: ${web}; font-src data: ${web}; media-src blob: ${web}; frame-src ${web}; connect-src ${web} ${live}; worker-src blob:; form-action 'none'; base-uri 'none'`;
}

const BRIDGE = `
(() => {
  let next = 1;
  const calls = new Map(), feeds = new Map(), metricFeeds = new Map();
  const send = (m) => parent.postMessage(m, '*');
  const call = (method, args) => new Promise((resolve, reject) => { const id = next++; calls.set(id, { resolve, reject }); send({ type: 'call', id, method, args }); });
  const feed = (kind) => (exchange, symbol, a, b) => {
    const cb = typeof a === 'function' ? a : b;
    const topic = [kind, exchange, symbol].concat(kind === 'candles' ? [a] : []).join('|');
    if (!feeds.has(topic)) { feeds.set(topic, new Set()); send({ type: 'subscribe', topic }); }
    feeds.get(topic).add(cb);
  };
  addEventListener('message', (e) => {
    if (e.source !== parent) return;
    const m = e.data;
    if (m.type === 'result') { const c = calls.get(m.id); calls.delete(m.id); if (c) m.error ? c.reject(new Error(m.error)) : c.resolve(m.result); }
    if (m.type === 'data') for (const cb of feeds.get(m.topic) || []) cb(m.value);
    if (m.type === 'metric') for (const cb of metricFeeds.get(m.id) || []) cb(m.values, m.time);
    if (m.type === 'measure') { const d = document.scrollingElement || document.body; send({ type: 'size', height: d.scrollHeight, seen: d.clientHeight, width: d.scrollWidth, seenWidth: d.clientWidth, film: [...document.querySelectorAll('video')].some((v) => v.readyState < 2), page: Boolean(document.querySelector('iframe')), blank: !document.body.innerText.trim() && !document.body.querySelector('canvas,svg,img,video,iframe,input,button') }); }
    if (m.type === 'theme') { const d = document.documentElement; d.dataset.theme = m.theme; d.removeAttribute('style'); for (const k in m.vars) d.style.setProperty(k, m.vars[k]); }
  });
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  window.desk = {
    ticker: feed('ticker'), book: feed('book'), candles: feed('candles'),
    arbitrage: (args) => call('arbitrage', args), funding: (args) => call('funding', args),
    accounts: () => call('accounts'), orders: () => call('orders'), strategies: () => call('strategies'),
    metricHistory: (id) => call('metricHistory', { id }),
    onMetric: (id, cb) => { if (!metricFeeds.has(id)) metricFeeds.set(id, new Set()); metricFeeds.get(id).add(cb); send({ type: 'metric', id }); },
    order: (intent) => call('order', intent),
    color: (name) => css('--' + name),
    number: (v, digits = 2) => Number(v).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }),
    line: (canvas, series, options = {}) => {
      const r = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight, g = canvas.getContext('2d');
      canvas.width = w * r; canvas.height = h * r; g.scale(r, r);
      const all = series.flatMap((s) => s.points.map((p) => p[1])).filter(Number.isFinite);
      if (!all.length) return;
      const xs = series.flatMap((s) => s.points.map((p) => p[0]));
      let lo = Math.min(...all, options.min ?? Infinity), hi = Math.max(...all, options.max ?? -Infinity); if (lo === hi) { lo -= 1; hi += 1; }
      const x0 = Math.min(...xs), x1 = Math.max(...xs) || 1, pad = 52;
      const X = (v) => (v - x0) / (x1 - x0 || 1) * (w - pad), Y = (v) => 8 + (hi - v) / (hi - lo) * (h - 16);
      g.font = '11px IBM Plex Sans Condensed, sans-serif'; g.fillStyle = css('--muted'); g.strokeStyle = css('--line');
      for (let i = 0; i < 4; i++) { const v = lo + (hi - lo) * i / 3; g.beginPath(); g.moveTo(0, Y(v)); g.lineTo(w - pad, Y(v)); g.stroke(); g.fillText(v.toPrecision(5), w - pad + 6, Y(v) + 4); }
      series.forEach((s, i) => { g.strokeStyle = s.color || css(['--accent', '--up', '--down', '--muted'][i % 4]); g.lineWidth = 1.5; g.beginPath(); s.points.forEach((p, j) => j ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.stroke(); });
    },
  };
  addEventListener('securitypolicyviolation', (e) => { let to = e.blockedURI; try { to = new URL(to).hostname || to; } catch {} send({ type: 'error', text: 'Blocked ' + to + ', because this panel has no access to that site' }); });
  addEventListener('error', (e) => send({ type: 'error', text: e.message + ' (line ' + e.lineno + ')' }));
  addEventListener('unhandledrejection', (e) => send({ type: 'error', text: String(e.reason && e.reason.message || e.reason) }));
  send({ type: 'ready' });
})();`;

const STYLE = `
:root{color-scheme:dark;--bg:#151b22;--raised:#1c242d;--line:#2a343f;--text:#dfe6ec;--muted:#8b99a6;--accent:#e8b04b;--up:#45b8a0;--down:#e9795d}
:root[data-theme=light]{color-scheme:light;--bg:#fff;--raised:#f1f4f6;--line:#d5dce2;--text:#17212b;--muted:#5b6975;--accent:#96610a;--up:#0d7f69;--down:#bd4527}
*{box-sizing:border-box}html,body{height:100%}
body{margin:0;padding:10px 12px;background:var(--bg);color:var(--text);font:13px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums;overflow:auto}
h1,h2,h3{font-size:13px;margin:0 0 6px;font-weight:600}
table{border-collapse:collapse;width:100%}th{color:var(--muted);font-weight:500;text-align:left}td,th{padding:4px 8px 4px 0;border-bottom:1px solid var(--line)}
button{background:var(--raised);color:var(--text);border:1px solid var(--line);border-radius:5px;padding:5px 11px;font:inherit;cursor:pointer}button:hover{border-color:var(--muted)}
input,select{background:var(--raised);color:var(--text);border:1px solid var(--line);border-radius:5px;padding:5px 8px;font:inherit}
canvas{width:100%;display:block}.up{color:var(--up)}.down{color:var(--down)}.muted{color:var(--muted)}`;

export const panelDocument = (panel: PanelSpec) =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${STYLE}</style><script>${BRIDGE}</script></head><body>${panel.html}</body></html>`;
