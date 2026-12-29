'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Search, X } from 'lucide-react';
import { BlogTags, TAG_CHIP_CLASS, TAG_KIND_CLASSES, tagMeta } from '@/components/blog-tags';
import { cn } from '@/lib/cn';
import type { BlogListItem } from '@/lib/blog';

const PER_PAGE_OPTIONS = [6, 12, 24, 48];
// most page slots shown in the pagination bar, counting each "…" as one slot
const MAX_PAGE_SLOTS = 10;
// tag filters shown before "Show all tags" is pressed
const COLLAPSED_TAG_COUNT = 12;

// Page 1 lives at /blog, later pages at /blog/page/N. Un-prefixed paths — <Link>
// prepends the basePath itself.
function pageHref(page: number): string {
  return page <= 1 ? '/blog' : `/blog/page/${page}`;
}

// Page numbers to show, with 'gap' where pages are skipped. Never more than
// MAX_PAGE_SLOTS entries; the first and last page are always included.
export function pageSlots(current: number, total: number): Array<number | 'gap'> {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (total <= MAX_PAGE_SLOTS) return range(1, total);
  const edge = MAX_PAGE_SLOTS - 2; // numbers shown next to one end before a single gap
  if (current <= edge - 2) return [...range(1, edge), 'gap', total];
  if (current >= total - edge + 3) return [1, 'gap', ...range(total - edge + 1, total)];
  return [1, 'gap', ...range(current - 2, current + 3), 'gap', total];
}

function matchesText(post: BlogListItem, words: string[]): boolean {
  if (words.length === 0) return true;
  const haystack = [post.title, post.description, post.author, ...post.tags.map((tag) => tagMeta(tag).label), ...post.tags]
    .join(' ')
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}

const pageButtonClass =
  'flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 font-medium text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground';

export function BlogList({ posts, routePage, defaultPerPage }: {
  posts: BlogListItem[];
  routePage: number;
  defaultPerPage: number;
}) {
  const [query, setQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [perPage, setPerPage] = useState(defaultPerPage);
  const [filteredPage, setFilteredPage] = useState(1);
  const [showAllTags, setShowAllTags] = useState(false);
  const [restored, setRestored] = useState(false);

  // While nothing is customized the list is exactly the server-rendered route
  // (/blog, /blog/page/N) and the page numbers are real links. Once a filter or a
  // page size is set, paging happens here and the state is kept in the query string.
  const isDefault = query.trim() === '' && selectedTags.length === 0 && perPage === defaultPerPage;

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const post of posts) {
      for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [posts]);

  // Restore filters from the query string (after hydration, so the first render
  // matches the server), e.g. when coming back from an article.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const known = new Set(allTags.map(([tag]) => tag));
    const per = Number(params.get('per'));
    const page = Number(params.get('p'));
    setQuery(params.get('q') ?? '');
    setSelectedTags((params.get('tags') ?? '').split(',').filter((tag) => known.has(tag)));
    if (PER_PAGE_OPTIONS.includes(per)) setPerPage(per);
    if (Number.isInteger(page) && page > 1) setFilteredPage(page);
    setRestored(true);
  }, [allTags]);

  const filtered = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return posts.filter(
      (post) => selectedTags.every((tag) => post.tags.includes(tag)) && matchesText(post, words),
    );
  }, [posts, query, selectedTags]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const page = Math.min(isDefault ? routePage : filteredPage, totalPages);
  const visible = filtered.slice((page - 1) * perPage, page * perPage);

  useEffect(() => {
    if (!restored) return;
    const params = new URLSearchParams();
    if (!isDefault) {
      if (query.trim() !== '') params.set('q', query.trim());
      if (selectedTags.length > 0) params.set('tags', selectedTags.join(','));
      if (perPage !== defaultPerPage) params.set('per', String(perPage));
      if (page > 1) params.set('p', String(page));
    }
    const search = params.toString();
    const url = window.location.pathname + (search ? `?${search}` : '');
    if (url !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, '', url);
    }
  }, [restored, isDefault, query, selectedTags, perPage, page, defaultPerPage]);

  function toggleTag(tag: string) {
    setSelectedTags((tags) => (tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag]));
    setFilteredPage(1);
  }

  function clearFilters() {
    setQuery('');
    setSelectedTags([]);
    setFilteredPage(1);
  }

  function pageControl(target: number, children: ReactNode, label?: string) {
    return isDefault ? (
      <Link href={pageHref(target)} aria-label={label} className={pageButtonClass}>
        {children}
      </Link>
    ) : (
      <button type="button" aria-label={label} onClick={() => setFilteredPage(target)} className={pageButtonClass}>
        {children}
      </button>
    );
  }

  const shownTags = showAllTags
    ? allTags
    : allTags.filter(([tag], index) => index < COLLAPSED_TAG_COUNT || selectedTags.includes(tag));
  const hasFilters = query.trim() !== '' || selectedTags.length > 0;

  return (
    <>
      <div className="mt-8 flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-0 flex-1 basis-60">
            <span className="sr-only">Search articles</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fd-muted-foreground" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setFilteredPage(1);
              }}
              placeholder="Search articles"
              className="w-full rounded-lg border bg-fd-background py-2 pl-9 pr-3 text-sm text-fd-foreground placeholder:text-fd-muted-foreground focus:outline-none focus:ring-2 focus:ring-fd-ring"
            />
          </label>
          <label className="flex shrink-0 items-center gap-2 text-sm text-fd-muted-foreground">
            Per page
            <select
              value={perPage}
              onChange={(event) => {
                setPerPage(Number(event.target.value));
                setFilteredPage(1);
              }}
              className="rounded-lg border bg-fd-background px-2 py-2 text-sm text-fd-foreground focus:outline-none focus:ring-2 focus:ring-fd-ring"
            >
              {PER_PAGE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by tag">
          {shownTags.map(([tag, count]) => {
            const { label, icon: Icon, kind } = tagMeta(tag);
            const active = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => toggleTag(tag)}
                className={cn(
                  TAG_CHIP_CLASS,
                  'cursor-pointer transition-colors',
                  active
                    ? 'border-fd-primary bg-fd-primary text-fd-primary-foreground'
                    : cn(TAG_KIND_CLASSES[kind], 'hover:border-fd-primary'),
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden />
                {label}
                <span className="opacity-70">{count}</span>
              </button>
            );
          })}
          {allTags.length > COLLAPSED_TAG_COUNT ? (
            <button
              type="button"
              onClick={() => setShowAllTags((value) => !value)}
              className="px-1 text-xs font-medium text-fd-muted-foreground underline-offset-2 hover:text-fd-foreground hover:underline"
            >
              {showAllTags ? 'Show fewer tags' : `Show all ${allTags.length} tags`}
            </button>
          ) : null}
        </div>
        {hasFilters ? (
          <div className="flex items-center gap-3 text-sm text-fd-muted-foreground" aria-live="polite">
            <span>
              {filtered.length} of {posts.length} articles
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="flex items-center gap-1 font-medium hover:text-fd-foreground"
            >
              <X className="size-3.5" aria-hidden />
              Clear filters
            </button>
          </div>
        ) : null}
      </div>
      <div className="mt-6 flex flex-col gap-4">
        {visible.map((post) => (
          <Link
            key={post.url}
            href={post.url}
            className="block rounded-xl border bg-fd-card p-6 transition-colors hover:bg-fd-accent"
          >
            <p className="text-sm text-fd-muted-foreground">
              <time dateTime={post.dateIso}>{post.dateLabel}</time>
              {post.author ? (
                <>
                  {' · By '}
                  <span className="font-medium text-fd-foreground">{post.author}</span>
                </>
              ) : null}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-fd-foreground">{post.title}</h2>
            {post.description ? (
              <p className="mt-2 text-sm text-fd-muted-foreground">{post.description}</p>
            ) : null}
            <div className="mt-4 flex items-end justify-between gap-4">
              <BlogTags tags={post.tags} />
              <span className="shrink-0 text-xs text-fd-muted-foreground">
                {post.readingMinutes} min read
              </span>
            </div>
          </Link>
        ))}
        {visible.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-fd-muted-foreground">
            No articles match these filters.
          </p>
        ) : null}
      </div>
      {totalPages > 1 ? (
        <nav aria-label="Blog pagination" className="mt-10 flex flex-wrap items-center justify-center gap-1.5 text-sm">
          {page > 1
            ? pageControl(page - 1, <ArrowLeft className="size-4" aria-hidden />, 'Newer articles')
            : null}
          {pageSlots(page, totalPages).map((slot, index) =>
            slot === 'gap' ? (
              <span key={`gap-${index}`} className="px-1 text-fd-muted-foreground" aria-hidden>
                …
              </span>
            ) : slot === page ? (
              <span
                key={slot}
                aria-current="page"
                className="flex h-9 min-w-9 items-center justify-center rounded-lg border border-fd-primary bg-fd-primary px-2 font-medium text-fd-primary-foreground"
              >
                {slot}
              </span>
            ) : (
              <span key={slot}>{pageControl(slot, slot, `Page ${slot}`)}</span>
            ),
          )}
          {page < totalPages
            ? pageControl(page + 1, <ArrowRight className="size-4" aria-hidden />, 'Older articles')
            : null}
        </nav>
      ) : null}
      <p className="mt-8 text-center text-sm text-fd-muted-foreground">
        {hasFilters
          ? `Showing ${filtered.length} of ${posts.length} articles`
          : `${posts.length} ${posts.length === 1 ? 'article' : 'articles'} published`}
      </p>
    </>
  );
}
