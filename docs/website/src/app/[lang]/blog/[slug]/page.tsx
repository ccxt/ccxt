import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Rss } from 'lucide-react';
import { SiDiscord, SiTelegram, SiX } from 'react-icons/si';
import { InlineTOC } from 'fumadocs-ui/components/inline-toc';
import { BlogTags } from '@/components/blog-tags';
import { BlogTopic } from '@/components/blog-topic';
import { getMDXComponents } from '@/components/mdx';
import { blog, blogAbsoluteBase, formatPostDate, postCanonicalUrl, postMarkdownUrl } from '@/lib/blog';
import { countForTopics, resolveTopic, topicCanonicalUrl, topicDescription, topicHeading, topicMetadata } from '@/lib/blog-topics';
import { appName, basePath } from '@/lib/shared';

// Render on demand, then cache (same policy as the docs pages).
export const revalidate = false;

// Brand marks and colors of the official channels (same links as the contact page).
const SOCIALS = [
  {
    href: 'https://x.com/ccxt_official',
    label: 'Follow on X',
    icon: <SiX className="size-3.5" aria-hidden />,
    className: 'bg-black ring-1 ring-white/20',
  },
  {
    href: 'https://t.me/ccxt_chat',
    label: 'Telegram',
    icon: <SiTelegram className="size-3.5" aria-hidden />,
    className: 'bg-[#26A5E4]',
  },
  {
    href: 'https://discord.gg/ccxt',
    label: 'Discord',
    icon: <SiDiscord className="size-3.5" aria-hidden />,
    className: 'bg-[#5865F2]',
  },
];

export default async function BlogPost(props: PageProps<'/[lang]/blog/[slug]'>) {
  const params = await props.params;
  const page = blog.getPage([params.slug]);
  if (!page) {
    // not an article: /blog/<topic> is a topic landing page (a post slug always wins)
    const topic = resolveTopic(params.slug);
    if (!topic || countForTopics([topic]) === 0) notFound();
    return <BlogTopic topics={[topic]} />;
  }
  const MDX = page.data.body;
  const date = new Date(page.data.date);

  return (
    <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-12">
      <div className="flex items-center justify-between gap-4 text-sm">
        <Link
          href="/blog"
          className="flex items-center gap-1.5 text-fd-muted-foreground transition-colors hover:text-fd-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden />
          All posts
        </Link>
        <Link
          href="/blog/rss.xml"
          className="flex items-center gap-1.5 text-fd-muted-foreground transition-colors hover:text-fd-foreground"
          title="Subscribe via RSS"
        >
          <Rss className="size-4" aria-hidden />
          RSS
        </Link>
      </div>
      <article className="mt-8">
        <header>
          <time dateTime={date.toISOString()} className="text-sm text-fd-muted-foreground">
            {formatPostDate(date)}
          </time>
          <h1 className="mt-2 text-4xl font-bold">{page.data.title}</h1>
          {page.data.description ? (
            <p className="mt-3 text-lg text-fd-muted-foreground">{page.data.description}</p>
          ) : null}
          <div className="mt-4 border-b pb-6">
            <p className="text-sm text-fd-muted-foreground">
              By <span className="font-medium text-fd-foreground">{page.data.author}</span>
            </p>
            <BlogTags tags={page.data.tags} linked className="mt-4" />
          </div>
        </header>
        <div className="prose mt-8 min-w-0">
          {page.data.toc.length > 2 ? <InlineTOC items={page.data.toc} /> : null}
          <MDX components={getMDXComponents()} />
        </div>
        <footer className="mt-12 border-t pt-6">
          <p className="text-sm text-fd-muted-foreground">
            Questions or feedback? Check our X page or reach out to us on Telegram or Discord.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {SOCIALS.map((social) => (
              <a
                key={social.href}
                href={social.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-85 ${social.className}`}
              >
                {social.icon}
                {social.label}
              </a>
            ))}
          </div>
        </footer>
      </article>
    </main>
  );
}

// No generateStaticParams: posts render on demand in server mode (nginx caches),
// matching the docs pages. The RSS feed at /blog/rss.xml is still fully static.
export async function generateMetadata(props: PageProps<'/[lang]/blog/[slug]'>): Promise<Metadata> {
  const params = await props.params;
  const page = blog.getPage([params.slug]);
  if (!page) {
    const topic = resolveTopic(params.slug);
    if (!topic) notFound();
    const count = countForTopics([topic]);
    if (count === 0) notFound();
    return topicMetadata(topicHeading([topic]), topicDescription([topic], count), topicCanonicalUrl([topic]), count);
  }
  const canonical = postCanonicalUrl(page);

  return {
    title: { absolute: `${page.data.title} | ${appName} Blog` },
    description: page.data.description,
    // every locale serves the same English post — one canonical, no hreflang variants
    alternates: {
      canonical,
      types: {
        'application/rss+xml': [{ title: `${appName} Blog`, url: `${blogAbsoluteBase}/blog/rss.xml` }],
        'text/markdown': postMarkdownUrl(page),
      },
    },
    openGraph: {
      type: 'article',
      siteName: appName,
      title: page.data.title,
      description: page.data.description,
      url: canonical,
      publishedTime: new Date(page.data.date).toISOString(),
      authors: [page.data.author],
      // a post's own image is used as-is (no declared size, since it varies per post)
      images: page.data.image
        ? [{ url: `${basePath}${page.data.image}` }]
        : [{ url: `${basePath}/og/home.png`, width: 1200, height: 630 }],
    },
  };
}
