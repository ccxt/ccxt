import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BlogTags } from '@/components/blog-tags';
import { getPostList } from '@/lib/blog';
import {
  filterByTopics,
  listCombinations,
  listTopics,
  topicDescription,
  topicHeading,
  topicPath,
  type Topic,
  type TopicLink,
} from '@/lib/blog-topics';

const chipClass =
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground';

function TopicLinks({ title, links }: { title: string; links: TopicLink[] }) {
  if (links.length === 0) return null;
  return (
    <div>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-fd-muted-foreground">{title}</h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={topicPath(link.topics)}>
            <Link href={topicPath(link.topics)} className={chipClass}>
              {link.label}
              <span className="opacity-70">{link.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Links to every topic landing page, grouped by kind. Shown on the blog index so
// crawlers (and readers) reach each topic in one hop.
export function BlogTopicDirectory({ className }: { className?: string }) {
  const topics = listTopics();
  return (
    <nav aria-label="Browse by topic" className={className}>
      <div className="flex flex-col gap-4">
        <TopicLinks title="Exchanges" links={topics.exchange} />
        <TopicLinks title="Languages" links={topics.language} />
        <TopicLinks title="Topics" links={topics.topic} />
      </div>
    </nav>
  );
}

// A topic landing page: /blog/<topic> or /blog/<topic>/<topic>. Server-rendered and
// unpaginated on purpose, so every matching article is one plain link away.
export async function BlogTopic({ topics }: { topics: Topic[] }) {
  const posts = filterByTopics(await getPostList(), topics);
  const single = topics.length === 1;
  const narrower = single ? listCombinations(topics[0]) : [];
  const byKind = (kind: Topic['kind']) =>
    narrower.filter((link) => link.topics.some((topic) => topic.slug !== topics[0].slug && topic.kind === kind));

  return (
    <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-12">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-fd-muted-foreground">
        <Link href="/blog" className="flex items-center gap-1.5 transition-colors hover:text-fd-foreground">
          <ArrowLeft className="size-4" aria-hidden />
          Blog
        </Link>
        {single
          ? null
          : topics.map((topic) => (
              <span key={topic.slug} className="flex items-center gap-1.5">
                <span aria-hidden>/</span>
                <Link href={topicPath([topic])} className="transition-colors hover:text-fd-foreground">
                  {topic.label}
                </Link>
              </span>
            ))}
      </nav>
      <h1 className="mt-6 text-4xl font-bold">{topicHeading(topics)}</h1>
      <p className="mt-3 text-fd-muted-foreground">{topicDescription(topics, posts.length)}</p>

      {narrower.length > 0 ? (
        <div className="mt-8 flex flex-col gap-4">
          <TopicLinks title={`${topics[0].label} by language`} links={byKind('language')} />
          <TopicLinks title={`${topics[0].label} by exchange`} links={byKind('exchange')} />
          <TopicLinks title={`${topics[0].label} by topic`} links={byKind('topic')} />
        </div>
      ) : null}

      <p className="mt-10 text-sm text-fd-muted-foreground">
        {posts.length} {posts.length === 1 ? 'article' : 'articles'}, newest first
      </p>
      <ul className="mt-4 flex flex-col gap-4">
        {posts.map((post) => (
          <li key={post.url} className="rounded-xl border bg-fd-card p-5">
            <p className="text-sm text-fd-muted-foreground">
              <time dateTime={post.dateIso}>{post.dateLabel}</time>
              {' · '}
              {post.readingMinutes} min read
            </p>
            <h2 className="mt-1 text-lg font-semibold">
              <Link href={post.url} className="text-fd-foreground hover:underline">
                {post.title}
              </Link>
            </h2>
            {post.description ? (
              <p className="mt-2 text-sm text-fd-muted-foreground">{post.description}</p>
            ) : null}
            <BlogTags tags={post.tags} linked className="mt-3" />
          </li>
        ))}
      </ul>
    </main>
  );
}
