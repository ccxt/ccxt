import type { NewsItem } from '../shared/types';

const FEEDS: [string, string][] = [
  ['CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/'],
  ['Cointelegraph', 'https://cointelegraph.com/rss'],
  ['Decrypt', 'https://decrypt.co/feed'],
  ['The Block', 'https://www.theblock.co/rss.xml'],
];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e) => {
      if (e[0] !== '#') return ENTITIES[e] ?? all;
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();

export function parseFeed(source: string, xml: string): NewsItem[] {
  return [...xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)].flatMap(([, body]) => {
    const get = (tag: string) => plain(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(body)?.[1] ?? '');
    const url = get('link');
    const title = get('title');
    if (!title || !/^https:\/\//.test(url)) return [];
    return [{ id: url, source, title: title.slice(0, 300), url, summary: get('description').slice(0, 500), time: Date.parse(get('pubDate')) || Date.now() }];
  });
}

export class News {
  items: NewsItem[] = [];
  private seen = new Set<string>();
  private timer = setInterval(() => void this.poll(), 120_000);

  constructor(private onItems: (fresh: NewsItem[]) => void) {
    void this.poll();
  }

  private async poll() {
    const first = !this.seen.size;
    const batches = await Promise.allSettled(FEEDS.map(async ([name, url]) => {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; feed reader)' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseFeed(name, await res.text());
    }));
    const fresh = batches.flatMap((b) => (b.status === 'fulfilled' ? b.value : [])).filter((n) => !this.seen.has(n.id));
    if (!fresh.length) return;
    fresh.forEach((n) => this.seen.add(n.id));
    this.items = [...fresh, ...this.items].sort((a, b) => b.time - a.time).slice(0, 300);
    this.onItems(first ? [] : fresh); // headlines from before the app opened are not events
  }

  search(query = '', limit = 20) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return this.items.filter((n) => !words.length || words.some((w) => `${n.title} ${n.summary}`.toLowerCase().includes(w))).slice(0, limit);
  }

  close() {
    clearInterval(this.timer);
  }
}
