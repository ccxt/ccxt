import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { BlogTopic } from '@/components/blog-topic';
import {
  canonicalOrder,
  countForTopics,
  duplicatedTopic,
  resolveTopic,
  topicCanonicalUrl,
  topicDescription,
  topicHeading,
  topicMetadata,
  topicPath,
  type Topic,
} from '@/lib/blog-topics';

// Render on demand, then cache (same policy as the other blog pages).
export const revalidate = false;

// /blog/<topic>/<topic>, e.g. /blog/binance/python: the articles that carry both.
// A pair has one URL (exchange, then language, then topic), the other order redirects.
function resolvePair(first: string, second: string): { topics: [Topic, Topic]; count: number } {
  const a = resolveTopic(first);
  const b = resolveTopic(second);
  if (!a || !b || a.slug === b.slug) notFound();
  const topics = canonicalOrder(a, b);
  if (topics[0].slug !== a.slug) permanentRedirect(topicPath(topics));
  const count = countForTopics(topics);
  if (count === 0) notFound();
  return { topics, count };
}

export default async function BlogTopicPair(props: PageProps<'/[lang]/blog/[slug]/[sub]'>) {
  const params = await props.params;
  const { topics } = resolvePair(params.slug, params.sub);
  return <BlogTopic topics={topics} />;
}

export async function generateMetadata(props: PageProps<'/[lang]/blog/[slug]/[sub]'>): Promise<Metadata> {
  const params = await props.params;
  const { topics, count } = resolvePair(params.slug, params.sub);
  // a pair that lists the same posts as one of its topics points at that topic's page
  const duplicate = duplicatedTopic(topics);
  const canonical = topicCanonicalUrl(duplicate ? [duplicate] : topics);
  return topicMetadata(topicHeading(topics), topicDescription(topics, count), canonical, count);
}
