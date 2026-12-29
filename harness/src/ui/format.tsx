import type { ReactNode } from 'react';

export const usd = (v: number, digits = 2) => `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
export const signed = (v: number, digits = 2, unit = '') => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}${unit}`;
export const price = (v?: number, digits?: number) => {
  if (v === undefined || v === null || !Number.isFinite(v)) return '–';
  const d = digits ?? (v >= 10_000 ? 1 : v >= 100 ? 2 : v >= 1 ? 3 : v >= 0.01 ? 4 : 7);
  return v.toLocaleString('en-US', { minimumFractionDigits: Math.min(d, 4), maximumFractionDigits: d });
};
/** Decimals the exchange itself uses in these prices, so neighbouring levels never look equal. */
export const decimals = (prices: number[]) => Math.min(8, Math.max(0, ...prices.map((p) => (String(p).split('.')[1] ?? '').length)));
export const words = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/(Bps|Pct|Usd)/g, (u) => ({ Bps: 'bps', Pct: '%', Usd: '$' })[u]!);
const NAMES: Record<string, string> = { okx: 'OKX', kucoin: 'KuCoin', htx: 'HTX', mexc: 'MEXC', bitmex: 'BitMEX', bitmart: 'BitMart', bingx: 'BingX', cryptocom: 'Crypto.com', coinex: 'CoinEx', whitebit: 'WhiteBIT', lbank: 'LBank', bitfinex: 'Bitfinex' };
export const venue = (id: string) => NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
export const amount = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e5 ? `${(v / 1e3).toFixed(1)}k` : Number(v.toPrecision(5)).toLocaleString('en-US', { maximumFractionDigits: 6 }));
export const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const ago = (t: number) => {
  const s = Math.max(0, (Date.now() - t) / 1000);
  return s < 60 ? 'now' : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86_400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86_400)}d`;
};
export const tone = (v?: number) => (v === undefined || v === 0 ? '' : v > 0 ? 'up' : 'down');

function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
    if (part.startsWith('`') && part.length > 2) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

/** Enough Markdown for chat. Builds elements, never HTML, so text from outside cannot become markup. */
export function Markdown({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const code: string[] = [];
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i]);
      out.push(<pre key={i}>{code.join('\n')}</pre>);
    } else if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      const items: string[] = [];
      const ordered = /^\s*\d/.test(line);
      while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s/, ''));
      i--;
      const List = ordered ? 'ol' : 'ul';
      out.push(<List key={i}>{items.map((t, n) => <li key={n}>{inline(t)}</li>)}</List>);
    } else if (line.startsWith('|') && /^\|[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
      const cells = (l: string) => l.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim());
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].startsWith('|')) rows.push(cells(lines[i++]));
      i--;
      out.push(<div className="scroll-x" key={i}><table><thead><tr>{head.map((h, n) => <th key={n}>{inline(h)}</th>)}</tr></thead><tbody>{rows.map((r, n) => <tr key={n}>{r.map((c, m) => <td key={m}>{inline(c)}</td>)}</tr>)}</tbody></table></div>);
    } else if (/^#{1,4}\s/.test(line)) out.push(<h4 key={i}>{inline(line.replace(/^#+\s/, ''))}</h4>);
    else if (line.trim()) {
      const para = [line];
      while (i + 1 < lines.length && lines[i + 1].trim() && !/^(\s*([-*]|\d+\.)\s|```|\||#)/.test(lines[i + 1])) para.push(lines[++i]);
      out.push(<p key={i}>{inline(para.join(' '))}</p>);
    }
  }
  return <div className="md">{out}</div>;
}
