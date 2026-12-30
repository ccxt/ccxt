import { notFound } from 'next/navigation';
import { blog, getPostMarkdown } from '@/lib/blog';

// Markdown version of a blog post, served at /blog/<slug>.md through the rewrite in
// next.config.mjs. Generated on demand + cached forever, like the docs markdown route.
export const revalidate = false;

export async function GET(_req: Request, { params }: RouteContext<'/llms.mdx/blog/[slug]'>) {
  const { slug } = await params;
  const page = blog.getPage([slug]);
  if (!page) notFound();

  return new Response(await getPostMarkdown(page), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
    },
  });
}
