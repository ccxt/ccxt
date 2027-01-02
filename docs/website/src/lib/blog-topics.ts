import type { Metadata } from 'next';
import { tagMeta } from '@/components/blog-tags';
import { blog, blogAbsoluteBase, type BlogListItem } from './blog';
import { appName, basePath } from './shared';

// Topic landing pages: /blog/<topic> and /blog/<topic>/<topic>, e.g. /blog/binance,
// /blog/python, /blog/binance/python. Every frontmatter tag is a topic; ALIASES adds
// a few broader ones that group several tags. They exist so each article is reachable
// through a crawlable, server-rendered list instead of only through pagination.

export type TopicKind = 'exchange' | 'language' | 'topic';

export interface Topic {
  slug: string;
  label: string;
  kind: TopicKind;
  // a post belongs to the topic when it carries any of these tags
  tags: string[];
  description?: string;
}

const ALIASES: Record<string, { label: string; tags: string[]; description: string }> = {
  'trading-bots': {
    label: 'Trading bots',
    tags: ['automation', 'strategies', 'backtesting', 'market-making'],
    description: 'Building, backtesting and automating crypto trading bots with CCXT.',
  },
};

// Landing pages are only linked and listed in the sitemap from this many posts up.
export const MIN_LISTED_POSTS = 3;

function tagCounts(): Map<string, number> {
  const counts = new Map<string, number>();
  for (const post of blog.getPages()) {
    for (const tag of post.data.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return counts;
}

function toKind(tag: string): TopicKind {
  const kind = tagMeta(tag).kind;
  return kind === 'exchange' || kind === 'language' ? kind : 'topic';
}

// The topic behind a URL segment, or undefined when it is neither an alias nor a tag in use.
export function resolveTopic(slug: string): Topic | undefined {
  const alias = ALIASES[slug];
  if (alias) return { slug, label: alias.label, kind: 'topic', tags: alias.tags, description: alias.description };
  if (!tagCounts().has(slug)) return undefined;
  return { slug, label: tagMeta(slug).label, kind: toKind(slug), tags: [slug] };
}

function matches(postTags: string[], topic: Topic): boolean {
  return topic.tags.some((tag) => postTags.includes(tag));
}

export function filterByTopics(posts: BlogListItem[], topics: Topic[]): BlogListItem[] {
  return posts.filter((post) => topics.every((topic) => matches(post.tags, topic)));
}

export function countForTopics(topics: Topic[]): number {
  return blog.getPages().filter((post) => topics.every((topic) => matches(post.data.tags, topic))).length;
}

// A pair that lists (nearly) the same posts as one of its topics on its own is a
// duplicate of that topic's page: /blog/binance/tutorials against /blog/binance, when
// all but one Binance post is a tutorial. "Nearly" is at most 2 posts or 5% missing.
// Returns the topic it duplicates (the closest one), or undefined when the pair narrows both.
export function duplicatedTopic(pair: Topic[]): Topic | undefined {
  if (pair.length !== 2) return undefined;
  const count = countForTopics(pair);
  let closest: { topic: Topic; missing: number } | undefined;
  for (const topic of pair) {
    const own = countForTopics([topic]);
    const missing = own - count;
    if (missing > Math.max(2, own * 0.05)) continue;
    if (!closest || missing < closest.missing) closest = { topic, missing };
  }
  return closest?.topic;
}

const KIND_ORDER: Record<TopicKind, number> = { exchange: 0, language: 1, topic: 2 };

// One URL per pair: exchange before language before topic, then alphabetical,
// so /blog/python/binance redirects to /blog/binance/python.
export function canonicalOrder(a: Topic, b: Topic): [Topic, Topic] {
  const byKind = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  const swap = byKind > 0 || (byKind === 0 && a.slug.localeCompare(b.slug) > 0);
  return swap ? [b, a] : [a, b];
}

export function topicPath(topics: Topic[]): string {
  return `/blog/${topics.map((topic) => topic.slug).join('/')}`;
}

export function topicCanonicalUrl(topics: Topic[]): string {
  return `${blogAbsoluteBase}${topicPath(topics)}`;
}

// "Binance articles", "Binance articles in Python", "Binance and WebSockets articles"
export function topicHeading(topics: Topic[]): string {
  if (topics.length === 1) return `${topics[0].label} articles`;
  const [first, second] = topics;
  if (second.kind === 'language') return `${first.label} articles in ${second.label}`;
  return `${first.label} and ${second.label} articles`;
}

export function topicDescription(topics: Topic[], count: number): string {
  if (topics.length === 1 && topics[0].description) return topics[0].description;
  const subject =
    topics.length === 1
      ? topics[0].label
      : topics[1].kind === 'language'
        ? `${topics[0].label} in ${topics[1].label}`
        : `${topics[0].label} and ${topics[1].label}`;
  return `${count} CCXT tutorials and guides about ${subject}: working code, explained step by step.`;
}

export interface TopicLink {
  topics: Topic[];
  label: string;
  count: number;
}

// Every topic with enough posts, grouped by kind, most posts first.
export function listTopics(): Record<TopicKind, TopicLink[]> {
  const groups: Record<TopicKind, TopicLink[]> = { exchange: [], language: [], topic: [] };
  const slugs = [...tagCounts().keys(), ...Object.keys(ALIASES)];
  for (const slug of slugs) {
    const topic = resolveTopic(slug);
    if (!topic) continue;
    const count = countForTopics([topic]);
    if (count >= MIN_LISTED_POSTS) groups[topic.kind].push({ topics: [topic], label: topic.label, count });
  }
  for (const kind of Object.keys(groups) as TopicKind[]) {
    groups[kind].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }
  return groups;
}

// Combinations of `topic` with another topic that have enough posts, e.g. the
// languages an exchange is covered in. Used for the "narrow down" links.
export function listCombinations(topic: Topic): TopicLink[] {
  const all = listTopics();
  const others = [...all.exchange, ...all.language, ...all.topic]
    .map((link) => link.topics[0])
    .filter((other) => other.slug !== topic.slug);
  const links: TopicLink[] = [];
  for (const other of others) {
    const pair = canonicalOrder(topic, other);
    const count = countForTopics(pair);
    // skip pairs that only repeat this page or the other topic's page
    if (count >= MIN_LISTED_POSTS && !duplicatedTopic(pair)) links.push({ topics: pair, label: other.label, count });
  }
  return links.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

// Pairs worth listing in the sitemap: an exchange together with a language.
export function listExchangeLanguagePairs(): TopicLink[] {
  const all = listTopics();
  const links: TopicLink[] = [];
  for (const exchange of all.exchange) {
    for (const language of all.language) {
      const pair = [exchange.topics[0], language.topics[0]];
      const count = countForTopics(pair);
      if (count >= MIN_LISTED_POSTS && !duplicatedTopic(pair)) links.push({ topics: pair, label: topicHeading(pair), count });
    }
  }
  return links;
}

// Page metadata shared by the topic landing pages (/blog/<topic> and /blog/<topic>/<topic>).
// Pages below MIN_LISTED_POSTS are thin: reachable, but kept out of the index (links still followed).
export function topicMetadata(heading: string, description: string, canonical: string, count: number): Metadata {
  return {
    title: { absolute: `${heading} | ${appName} Blog` },
    description,
    ...(count < MIN_LISTED_POSTS ? { robots: { index: false, follow: true } } : {}),
    alternates: {
      canonical,
      types: {
        'application/rss+xml': [{ title: `${appName} Blog`, url: `${blogAbsoluteBase}/blog/rss.xml` }],
      },
    },
    openGraph: {
      type: 'website',
      siteName: appName,
      title: `${heading} | ${appName} Blog`,
      description,
      url: canonical,
      images: [{ url: `${basePath}/og/home.png`, width: 1200, height: 630 }],
    },
  };
}
