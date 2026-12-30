// Cross-posts blog articles (content/blog/*.mdx) to dev.to, with canonical_url
// pointing back at ccxt.com/blog so the original keeps the SEO credit.
//
//   node --env-file=../../.env scripts/publish-devto.mjs --only <slug>   # one article
//   node --env-file=../../.env scripts/publish-devto.mjs --all           # every article not on dev.to yet
//   ... --dry-run   print what would be sent, post nothing (needs no key)
//   ... --draft     create as unpublished drafts instead of publishing
//   ... --update    re-send articles already on dev.to (after a blog edit or a converter fix)
//
// The API key is read from the environment (DEV_TO_API_KEY, or any DEV_TO* / DEVTO*
// variable). Articles whose canonical URL already exists on the account are skipped,
// so the script is safe to re-run.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BLOG_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'content', 'blog');
const BLOG_URL = 'https://ccxt.com/blog';
const DOCS_ORIGIN = 'https://docs.ccxt.com';
const API = 'https://dev.to/api';
// dev.to throttles article creation; stay well under it and back off on 429
const DELAY_MS = 35_000;
const UPDATE_DELAY_MS = 5_000;

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const onlyIndex = args.indexOf('--only');
const only = onlyIndex === -1 ? undefined : args[onlyIndex + 1];
const dryRun = flag('--dry-run');
const published = !flag('--draft');
const update = flag('--update');

function apiKey() {
  const name = Object.keys(process.env).find((key) => /^DEV_?TO/i.test(key) && process.env[key]);
  return name ? process.env[name] : undefined;
}

function parsePost(slug) {
  const raw = readFileSync(join(BLOG_DIR, `${slug}.mdx`), 'utf8');
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`${slug}: no frontmatter`);
  const meta = {};
  for (const line of match[1].split('\n')) {
    const field = line.match(/^([a-z]+):\s*(.*)$/);
    if (!field) continue;
    let value = field[2].trim();
    // titles and descriptions are JSON-compatible double-quoted YAML strings
    if (value.startsWith('"')) value = JSON.parse(value);
    else if (value.startsWith("'")) value = value.slice(1, -1).replaceAll("''", "'");
    meta[field[1]] = value;
  }
  const tags = String(meta.tags ?? '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  return { slug, meta, tags, body: match[2] };
}

// A line that begins a new block, so it must never be merged into the line above it.
const BLOCK_START = /^(#{1,6}\s|[-*+]\s|\d+[.)]\s|\||<|!\[|(?:[-*_]\s*){3,}$)/;
// A line the next one must not be merged into: heading, table row, HTML, rule, or an
// explicit hard break (two trailing spaces or a backslash).
const NO_CONTINUATION = /^\s*(#{1,6}\s|\||<|(?:[-*_]\s*){3,}$)|( {2}|\\)$/;

// MDX -> the Markdown dev.to renders: no imports or components, no fumadocs code
// tabs, absolute links, and paragraphs on one line. dev.to turns every newline inside
// a paragraph into a <br>, so the hard-wrapped source lines have to be joined.
function toDevtoMarkdown(post) {
  const canonical = `${BLOG_URL}/${post.slug}`;
  const out = [];
  let inFence = false;
  // whether the last line in `out` is prose that a following line may be joined to
  let open = false;
  const pushBlock = (...lines) => {
    out.push(...lines);
    open = false;
  };
  const pushText = (line) => {
    const quote = line.match(/^\s*>\s?/);
    const text = (quote ? line.slice(quote[0].length) : line).trim();
    const last = out[out.length - 1] ?? '';
    const sameContainer = Boolean(quote) === /^\s*>/.test(last);
    if (open && text !== '' && sameContainer && !BLOCK_START.test(text)) {
      out[out.length - 1] = `${last} ${text}`;
    } else {
      out.push(line);
    }
    open = text !== '' && !NO_CONTINUATION.test(quote ? text : line);
  };
  for (const line of post.body.split('\n')) {
    const fence = line.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (!inFence) {
        const info = fence[3].trim();
        const tab = info.match(/tab="([^"]+)"/);
        if (tab) pushBlock(`**${tab[1]}**`, '');
        pushBlock(`${fence[1]}${fence[2]}${info.split(/\s+/)[0]}`);
      } else {
        pushBlock(line);
      }
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      pushBlock(line);
      continue;
    }
    if (/^(import|export)\s/.test(line)) continue;
    if (/^<[A-Z][A-Za-z]*[^>]*\/>\s*$/.test(line)) {
      pushBlock(`*This part of the article is interactive. [Open it on ccxt.com](${canonical}).*`);
      continue;
    }
    pushText(
      line
        .replaceAll('](/blog', `](${BLOG_URL}`)
        .replaceAll('](/docs', `](${DOCS_ORIGIN}/docs`)
        .replaceAll('](/images', `](${DOCS_ORIGIN}/images`),
    );
  }
  return `${out.join('\n').trim()}\n\n---\n\n*Originally published on the [CCXT blog](${canonical}).*\n`;
}

function toArticle(post) {
  const article = {
    title: post.meta.title,
    description: post.meta.description,
    body_markdown: toDevtoMarkdown(post),
    published,
    canonical_url: `${BLOG_URL}/${post.slug}`,
    // dev.to allows 4 tags, letters and digits only
    tags: post.tags.map((tag) => tag.toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean).slice(0, 4),
  };
  if (post.meta.image) article.main_image = `${DOCS_ORIGIN}${post.meta.image}`;
  return article;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(path, key, init = {}) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        'api-key': key,
        'Content-Type': 'application/json',
        Accept: 'application/vnd.forem.api-v1+json',
        'User-Agent': 'blog-crosspost-script',
      },
    });
    if (response.status === 429 && attempt <= 5) {
      const wait = (Number(response.headers.get('retry-after')) || 60) * 1000;
      console.log(`  rate limited, waiting ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      continue;
    }
    const text = await response.text();
    if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} -> ${response.status}: ${text.slice(0, 500)}`);
    return JSON.parse(text);
  }
}

// canonical URLs of everything already on the account (published and drafts)
async function existingCanonicals(key) {
  const seen = new Map();
  for (let page = 1; ; page++) {
    const batch = await request(`/articles/me/all?per_page=100&page=${page}`, key);
    for (const article of batch) {
      if (article.canonical_url) seen.set(article.canonical_url.replace(/\/$/, ''), { id: article.id, url: article.url });
    }
    if (batch.length < 100) return seen;
  }
}

async function main() {
  if (!only && !flag('--all')) {
    console.error('Pass --only <slug> or --all (add --dry-run to preview, --draft for drafts).');
    process.exit(1);
  }
  const slugs = readdirSync(BLOG_DIR).filter((file) => file.endsWith('.mdx')).map((file) => file.slice(0, -4));
  if (only && !slugs.includes(only)) throw new Error(`No such post: ${only}`);
  // oldest first, so the dev.to profile ends up in the same order as the blog
  const posts = (only ? [only] : slugs)
    .map(parsePost)
    .sort((a, b) => new Date(a.meta.date) - new Date(b.meta.date));

  if (dryRun) {
    for (const post of posts) {
      const article = toArticle(post);
      if (only) console.log(JSON.stringify({ ...article, body_markdown: undefined }, null, 2), `\n\n${article.body_markdown}`);
      else console.log(`${post.slug}  [${article.tags.join(', ')}]  ${article.body_markdown.length} chars`);
    }
    console.log(`\nDry run: ${posts.length} article(s), nothing sent.`);
    return;
  }

  const key = apiKey();
  if (!key) throw new Error('No dev.to API key in the environment (expected DEV_TO_API_KEY or another DEV_TO* variable).');
  const existing = await existingCanonicals(key);
  if (update) {
    // re-send the body of articles that are already on dev.to; creates nothing
    const targets = posts.filter((post) => existing.has(`${BLOG_URL}/${post.slug}`));
    console.log(`${targets.length} to update, ${posts.length - targets.length} not on dev.to (left alone)`);
    for (const [index, post] of targets.entries()) {
      const { id, url } = existing.get(`${BLOG_URL}/${post.slug}`);
      const { published: _keepCurrentState, ...article } = toArticle(post);
      await request(`/articles/${id}`, key, { method: 'PUT', body: JSON.stringify({ article }) });
      console.log(`updated ${post.slug} -> ${url}`);
      if (index < targets.length - 1) await sleep(UPDATE_DELAY_MS);
    }
    return;
  }
  const pending = posts.filter((post) => {
    const found = existing.get(`${BLOG_URL}/${post.slug}`);
    if (found) console.log(`skip   ${post.slug} (already at ${found.url})`);
    return !found;
  });
  console.log(`${pending.length} to ${published ? 'publish' : 'save as draft'}, ${posts.length - pending.length} already on dev.to`);
  for (const [index, post] of pending.entries()) {
    const created = await request('/articles', key, { method: 'POST', body: JSON.stringify({ article: toArticle(post) }) });
    console.log(`posted ${post.slug} -> ${created.url}`);
    if (index < pending.length - 1) await sleep(DELAY_MS);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
