# CCXT documentation site

The [docs.ccxt.com](https://docs.ccxt.com) site, built with [Fumadocs](https://fumadocs.dev)
on Next.js 16 (App Router). It runs as a **standalone Node server** (containerized), not a
static export, and is served behind nginx under the **`/v2`** base path while it coexists
with the old Docsify site.

## How content is produced

The pages are **generated**, not hand-written here:

```
ts/src/*.ts (JSDoc) ──jsdoc2md/examples2md──▶ wiki/*.md ──build/wiki-to-fumadocs.ts──▶ docs/website/content/docs/** (gitignored)
```

- `wiki/*.md` (committed) is the shared source for both this site and the GitHub wiki.
- `build/wiki-to-fumadocs.ts` converts it to `docs/website/content/docs/**` (gitignored — regenerate, don't edit).
- `examples2md.js` generates the per-language example pages (JS/Python/TS/PHP/C#/Go/Java/Rust) under `wiki/examples/`.

The one exception is `wiki/comparisons/` — the hand-written "CCXT vs \<X>" pages served at
`/docs/comparisons`. They are committed markdown, and their metadata (title, description,
hub grouping) rides in HTML comments so the same file also renders on the Docsify site.
Files starting with `_` there are authoring notes and are never published; `_template.md`
is the contract for a new page. Verify every CCXT-side figure with
`node build/comparisons-facts.cjs <exchange>`.

## Local development

From the **repo root**:

```bash
npm run fumadocs-content   # wiki/*.md -> docs/website/content/docs
npm run fumadocs-dev       # the above + `next dev` in docs/website/
```

Or directly in `docs/website/` once content exists: `npm run dev` (http://localhost:3000).
Full production build: `npm run fumadocs-build` (converter + `npm run build`).

`npm run build` first runs `npm run og-images` (`scripts/generate-og-images.mjs`), which
renders the Open Graph cards into `public/og/` (gitignored): `og/home.png` and
`og/docs/<...slugs>/image.png` for every default-locale docs page. They are static files, not
route handlers, so they are served with a `Content-Length`. Since Next 16.4.5, Next strips
`Content-Length` from route-handler responses, and Telegram's link-preview crawler won't
fetch a chunked `og:image`. `next dev` doesn't generate them; run `npm run og-images` once to
preview cards locally.

> The site is normally served under `/v2`. To preview that path locally, set
> `NEXT_BASE_PATH=/v2` (and `NEXT_PUBLIC_SITE_URL`) before `npm run build && npm run start`.

## Key files

| Path | Purpose |
| --- | --- |
| `src/lib/source.ts` | Fumadocs content source adapter (`loader()`). |
| `src/lib/layout.shared.tsx` | Shared layout options (nav title/logo, section links). |
| `src/app/(home)` | Landing page + layout (animated hero, install commands, Ask-AI). |
| `src/app/docs` | Docs layout + catch-all page (`[[...slug]]`), examples card grid. |
| `src/app/api/search/route.ts` | Static Orama search index. |
| `src/app/api/chat/route.ts` | Ask-AI chat (OpenRouter, server-side). |
| `source.config.ts` | Fumadocs MDX config (rehype-raw, frontmatter schema). |

## Deploy

Containerized (`Dockerfile`, `output: 'standalone'`) and deployed by
`.github/workflows/docs-fumadocs.yml`: build amd64 image → push to GHCR → SSH to the box →
canary smoke-test on a temp port → promote (zero-downtime).

- **`OPENROUTER_API_KEY`** (Ask-AI) is provided only at runtime via a root-only env-file on
  the box — never baked into the image or committed.
- Required GitHub secrets and the cutover-to-root checklist are documented on the PR.
- **Framing:** `https://ccxt.com` may embed docs in an iframe. Next sets
  `Content-Security-Policy: frame-ancestors 'self' https://ccxt.com` (see `next.config.mjs`);
  the deploy job also drops nginx `X-Frame-Options: SAMEORIGIN` and keeps the same CSP on the
  box so cross-origin embeds are not blocked at the edge.

## Analytics

Web and product analytics go to PostHog (EU cloud) through `posthog-js`, initialised in
`src/instrumentation-client.ts`. Everything is off unless the build sets
`NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN`: local dev, forks and CI send nothing and do not load
`posthog-js` at all. Server mode only: the static export (`NEXT_OUTPUT=export`) has no rewrites,
so build it without a token.

- **Config:** the deploy passes the repository variable `DOCS_POSTHOG_PROJECT_TOKEN` (and the
  optional `DOCS_POSTHOG_HOST`, default `https://eu.i.posthog.com`) as Docker build args. In
  the PostHog project, enable **Settings > Project > Web analytics > Cookieless tracking**, or
  PostHog discards the events.
- **Privacy:** `cookieless_mode: 'always'` (no cookies or browser storage; unique visitors are
  counted with a server-side hash), `person_profiles: 'never'`, Do Not Track respected, no
  session recording. No consent banner is needed for PostHog.
- **Relay:** requests go to `/cx-relay` on the docs' own origin, which `next.config.mjs`
  rewrites to PostHog, so ad blockers that drop `*.posthog.com` still let them through.
  `src/proxy.ts` leaves that path out of locale routing.
- **Automatic:** `$pageview` and `$pageleave` on every client-side navigation, autocapture
  of clicks, `$web_vitals`, and `$exception` for unhandled browser errors (`capture_exceptions`,
  plus `src/app/global-error.tsx` for errors the root error boundary catches).
- **Server** (`src/lib/posthog-server.ts`, `posthog-node`, same token and switch): personless
  events only (`$process_person_profile: false`, GeoIP off), never an IP, a question or an
  answer.
  - Error tracking: `onRequestError` in `src/instrumentation.ts` (Server Components, route
    handlers, Server Actions; only the method and route path go with it), uncaught
    exceptions and unhandled rejections, and failed health-monitor sweeps. Each goes with its
    class and stack frames only: a `beforeSend` hook replaces the error message with the class
    name, since a message can quote paths or upstream text.
  - Logs: warn/error records in PostHog Logs with `service.name` `ccxt-docs` (native
    `posthog-node` logs, no OpenTelemetry packages).
  - LLM analytics: one `$ai_generation` per Ask-AI request (`src/app/api/chat/route.ts`):
    model, provider, input/output tokens, latency, finish reason, steps, error class.
- **Explicit events** (`src/lib/analytics.ts`, sent with `track()`):

| Event | Properties | Where |
| --- | --- | --- |
| `docs_code_copied` | `surface` (`code_block`, `install`), `item`, `section`, `page` | copy buttons on code blocks and the homepage install commands |
| `docs_search` | `query_length`, `results`, `locale` (never the query) | search dialog, once typing settles |
| `docs_language_changed` | `from`, `to` | language switcher |
| `docs_cta_clicked` | `cta`, `item`, `section`, `page` | homepage buttons and links (`data-docs-cta`) |
| `docs_tab_selected` | `tab`, `section`, `page` | homepage install tabs (language, assistant) |
| `docs_outbound_clicked` | `destination` (`github`, `discord`, `telegram`), `page` | any link to those sites |
| `docs_ai_opened` | `page` | Ask-AI button |
| `docs_ai_question_sent` | `length`, `page` (never the question) | Ask-AI input |

Homepage values. Every one is a fixed id from the page source (`data-docs-cta`, `data-docs-item`,
`data-docs-section`, `data-docs-tab`), never text a visitor typed:

| Section | Copies (`item`) | Tabs (`tab`) | Clicks (`cta`, with `item`) |
| --- | --- | --- | --- |
| hero | | | `get_started`, `read_manual` |
| `install_skills` (AI agent one-liner) | `skills_script` | | `skills_view_script` |
| `install_library` | `library_js`, `library_py`, `library_php`, `library_cs`, `library_go`, `library_java`, `library_rust` | `js`, `py`, `php`, `cs`, `go`, `java`, `rust` | |
| `assistant_one_click` (Add to buttons above the tabs) | | | `oneclick_claude`, `oneclick_chatgpt`, `oneclick_grok`, `oneclick_hermes`, `oneclick_cursor`, `oneclick_vscode` |
| `assistant` (CCXT in Claude and ChatGPT) | `claude_marketplace`, `claude_code_plugin`, `chatgpt_mcp_url`, `codex_marketplace`, `codex_plugin`, `other_mcp_url` | `claude`, `claude-code`, `chatgpt`, `codex`, `other` | `claude_add_connector`, `assistant_steps` (item: the tab), `assistant_local_setup` |
| doc cards | | | `card` (item: `cardInstall`, `cardManual`, `cardMcp`, ...) |

GitHub, Discord and Telegram links send `docs_outbound_clicked`.
