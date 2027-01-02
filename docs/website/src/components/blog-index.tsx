import Link from 'next/link';
import { Rss } from 'lucide-react';
import { BlogList } from '@/components/blog-list';
import { BlogTopicDirectory } from '@/components/blog-topic';
import { blogDescription, getPostList, POSTS_PER_PAGE } from '@/lib/blog';

// `page` is the page of the route (/blog is 1, /blog/page/N is N). The list gets
// every post, because filtering and custom page sizes are applied in the browser.
export async function BlogIndex({ page }: { page: number }) {
  return (
    <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-12">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold">Blog</h1>
          <p className="mt-3 text-fd-muted-foreground">{blogDescription}</p>
        </div>
        <Link
          href="/blog/rss.xml"
          className="flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
          title="Subscribe via RSS"
        >
          <Rss className="size-4" aria-hidden />
          RSS
        </Link>
      </div>
      <BlogList posts={await getPostList()} routePage={page} defaultPerPage={POSTS_PER_PAGE} />
      <section className="mt-12 border-t pt-8">
        <h2 className="text-xl font-semibold">Browse by topic</h2>
        <BlogTopicDirectory className="mt-4" />
      </section>
    </main>
  );
}
