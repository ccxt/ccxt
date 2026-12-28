import { blogPosts } from 'collections/server';
import { toFumadocsSource } from 'fumadocs-mdx/runtime/server';
import { loader } from 'fumadocs-core/source';
import { blogSiteUrl } from './shared';

// The blog is English-only (no i18n on this loader): every locale renders the same
// posts, and the canonical URL is always the un-prefixed /blog/<slug>.
export const blog = loader({
  baseUrl: '/blog',
  source: toFumadocsSource(blogPosts, []),
});

export type BlogPost = ReturnType<typeof blog.getPages>[number];

export const blogDescription =
  'News, release deep-dives, and multi-language guides from the CCXT team — the open-source library connecting 100+ cryptocurrency exchanges.';

export const POSTS_PER_PAGE = 6;

export function getSortedPosts(): BlogPost[] {
  return [...blog.getPages()].sort(
    (a, b) => new Date(b.data.date).getTime() - new Date(a.data.date).getTime(),
  );
}

// Plain, serializable summary of a post: what the blog list (a client component,
// which filters and paginates in the browser) needs, without the MDX body.
export interface BlogListItem {
  url: string;
  title: string;
  description: string;
  author: string;
  dateIso: string;
  dateLabel: string;
  tags: string[];
}

export function getPostList(): BlogListItem[] {
  return getSortedPosts().map((post) => ({
    url: post.url,
    title: post.data.title,
    description: post.data.description ?? '',
    author: post.data.author,
    dateIso: new Date(post.data.date).toISOString(),
    dateLabel: formatPostDate(post.data.date),
    tags: post.data.tags,
  }));
}

export function getTotalPages(): number {
  return Math.max(1, Math.ceil(blog.getPages().length / POSTS_PER_PAGE));
}

// Absolute URL prefix for blog canonical/OG/RSS/sitemap links. The blog's public
// home is ccxt.com/blog (proxied here), so this deliberately ignores siteUrl/basePath.
export const blogAbsoluteBase = blogSiteUrl;

// Canonical, locale-less absolute URL of a post — used for <link rel=canonical>,
// the RSS feed, and syndication (dev.to/Hashnode/Medium canonical_url).
export function postCanonicalUrl(post: BlogPost): string {
  return `${blogAbsoluteBase}${post.url}`;
}

export function formatPostDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
