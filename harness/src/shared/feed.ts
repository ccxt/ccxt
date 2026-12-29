export interface FeedItem {
  id: string;
  title: string;
  summary?: string;
  source?: string;
  url?: string;
  /** ms */
  time?: number;
  tone?: 'up' | 'down';
}

const pick = (o: any, names: string[]) => {
  for (const n of names) if (o[n] !== undefined && o[n] !== null && o[n] !== '') return o[n];
};
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : typeof v === 'number' ? String(v) : v && typeof v === 'object' ? String((v as any).name ?? (v as any).title ?? '') : '');

function when(v: unknown): number | undefined {
  if (v === undefined) return;
  const n = typeof v === 'number' || /^\d{9,16}$/.test(String(v)) ? Number(v) : Date.parse(String(v));
  if (!Number.isFinite(n)) return;
  return n < 1e11 ? n * 1000 : n > 1e14 ? n / 1000 : n;
}

/** The longest list of objects anywhere near the top. Servers call it articles, items, results, data and so on. */
function rows(v: any, depth = 0): any[] {
  if (Array.isArray(v)) return v.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
  if (!v || typeof v !== 'object' || depth > 2) return [];
  return Object.values(v).map((x) => rows(x, depth + 1)).sort((a, b) => b.length - a.length)[0] ?? [];
}

const plain = (o: any) =>
  Object.entries(o)
    .filter(([k, v]) => ['string', 'number'].includes(typeof v) && !/hash|id$|time|date|url|link/i.test(k) && String(v).length < 60)
    .slice(0, 6)
    .map(([k, v]) => `${k.replace(/_/g, ' ')} ${typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: v < 1 ? 6 : 2 }) : v}`)
    .join(', ');

/** Turns whatever an MCP tool answered into rows for a window. There is no standard for this, so it goes by common names. */
export function readFeed(raw: string): FeedItem[] {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return raw.split('\n').map((l) => l.replace(/^[\s\-*\d.)]+/, '').trim()).filter(Boolean).slice(0, 60).map((l) => ({ id: l.slice(0, 200), title: l.slice(0, 300) }));
  }
  const items = rows(data).slice(0, 60).flatMap((o): FeedItem[] => {
    const title = text(pick(o, ['title', 'headline', 'name', 'text', 'message', 'event'])) || plain(o);
    if (!title) return [];
    const url = String(pick(o, ['link', 'url', 'href']) ?? '');
    const mood = String(pick(o, ['sentiment', 'mood', 'tone']) ?? '').toLowerCase();
    return [{
      id: String(pick(o, ['id', 'guid', 'hash']) ?? (url || title)).slice(0, 300),
      title: title.slice(0, 300),
      summary: text(pick(o, ['description', 'summary', 'excerpt'])).slice(0, 400) || undefined,
      source: text(pick(o, ['source', 'publisher', 'blockchain', 'exchange'])).slice(0, 60) || undefined,
      url: /^https:\/\//.test(url) ? url : undefined,
      time: when(pick(o, ['pubDate', 'published_at', 'publishedAt', 'published', 'timestamp', 'time', 'date', 'datetime', 'created_at', 'createdAt'])),
      tone: /bull|posit/.test(mood) ? 'up' : /bear|negat/.test(mood) ? 'down' : undefined,
    }];
  });
  return items.sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
}
