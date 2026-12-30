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
  // newest first; posts sharing a timestamp fall back to their URL so the order is
  // the same on every page, in the RSS feed and in llms.txt
  return [...blog.getPages()].sort(
    (a, b) =>
      new Date(b.data.date).getTime() - new Date(a.data.date).getTime() || a.url.localeCompare(b.url),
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
  readingMinutes: number;
}

// Processed markdown is inlined at build time (the runner image has no content/ dir);
// drop fumadocs heading anchors ("## Title [#title]") so headings aren't duplicated.
async function getPostBody(post: BlogPost): Promise<string> {
  return (await post.data.getText('processed')).replace(/^(#{1,6} .*?) \[#[^\]\n]+\]$/gm, '$1');
}

// Reading time the way dev.to computes it: words (split on non-word characters) at
// 275 a minute, rounded up.
async function getReadingMinutes(post: BlogPost): Promise<number> {
  const body = await getPostBody(post);
  return Math.max(1, Math.ceil(body.split(/\W+/).length / 275));
}

export async function getPostList(): Promise<BlogListItem[]> {
  return Promise.all(
    getSortedPosts().map(async (post) => ({
      url: post.url,
      title: post.data.title,
      description: post.data.description ?? '',
      author: post.data.author,
      dateIso: new Date(post.data.date).toISOString(),
      dateLabel: formatPostDate(post.data.date),
      tags: post.data.tags,
      readingMinutes: await getReadingMinutes(post),
    })),
  );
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

// Markdown version of a post, for AI agents: /blog/<slug>.md, linked from llms.txt.
export function postMarkdownUrl(post: BlogPost): string {
  return `${postCanonicalUrl(post)}.md`;
}

export async function getPostMarkdown(post: BlogPost): Promise<string> {
  const body = await getPostBody(post);
  const lines = [
    `# ${post.data.title}`,
    '',
    ...(post.data.description ? [`> ${post.data.description}`, ''] : []),
    `- Author: ${post.data.author}`,
    `- Published: ${new Date(post.data.date).toISOString().slice(0, 10)}`,
    ...(post.data.tags.length > 0 ? [`- Tags: ${post.data.tags.join(', ')}`] : []),
    `- URL: ${postCanonicalUrl(post)}`,
    '',
    body.trim(),
    '',
  ];
  return lines.join('\n');
}

// "## Blog" section of llms.txt: one markdown link per post, newest first.
export function getBlogLlmsIndex(): string {
  const links = getSortedPosts().map((post) => `- [${post.data.title}](${postMarkdownUrl(post)})`);
  return ['## Blog', '', ...links].join('\n');
}

export function formatPostDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
