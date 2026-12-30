# Hosted CCXT MCP server — design

Status: **phase 1 in progress** (anonymous, public market data). Phase 2 (sign-in, server-stored exchange keys, account tools) is designed for here but not built.

The local stdio server (`mcp/`, npm package `ccxt-mcp`) stays and keeps its users. Both servers share one codebase: the hosted server is a second entry point over the same tool registrations, with a stricter tool profile and a multi-tenant runtime around it. Background research, with sources, is summarised in the PR description.

## Goals

- **One URL** that users add to Claude (web, desktop, mobile, Claude Code) and ChatGPT (web, desktop, mobile, Codex). No install, no Node.js, no API keys.
- **Phase 1:** public market data from an allowlist of exchanges, interactive views (MCP Apps) inside the chat, and a clear answer (from the server instructions) when a user asks for account data or trading: that needs the local server today and the hosted server later.
- **Observability** from day one: PostHog MCP analytics and server logs in PostHog Logs.
- **Distribution** as a plugin/connector in the Claude and OpenAI directories, and by direct URL before any listing.
- **Phase 2 is additive:** nothing in phase 1 has to be undone to add accounts.

## Non-goals for phase 1

Accounts, stored keys, private endpoints, trading, `watch_*` tools (an internal shared hub feeds the live views instead, see "Live views"), generic method executors (`call_read_method`, `call_implicit_get`, `describe_method`), order routing (`fetch_route`, `execute_route`), and browser-side signing of exchange requests.

## Endpoint and URL layout

- **Canonical MCP URL:** `https://mcp.ccxt.com/mcp` (config `PUBLIC_BASE_URL` + `MCP_PATH`). It is also the phase-2 OAuth resource identifier (RFC 8707 audience), the input of Claude's `_meta.ui.domain` hash and the MCP Registry `remotes[].url`, so it must not change once submitted to a directory.
- `https://docs.ccxt.com/mcp`, the address before mcp.ccxt.com, stays served for earlier installs (same container, `ALLOWED_HOSTS` lists both names).
- mcp.ccxt.com and docs.ccxt.com are served by nginx. That nginx proxies these paths to the MCP service and nothing else:
  - `/mcp` — the MCP endpoint (POST only; GET and DELETE answer 405 as the spec allows).
  - `/.well-known/openai-apps-challenge` — OpenAI directory domain verification (plain-text token from config).
  - `/.well-known/oauth-protected-resource/mcp` — reserved for phase 2 (Protected Resource Metadata, RFC 9728); 404 in phase 1.
- Health (`/healthz`) and readiness (`/readyz`) are served on the service's port but not proxied publicly.

## Protocol, SDK and framework

- **MCP TypeScript SDK v2** (`@modelcontextprotocol/server`, `@modelcontextprotocol/hono`) for both servers, with zod 4 (already on master). SDK v1 is the maintenance line: it speaks protocol revisions up to 2025-11-25 only and is guaranteed support only until about 2027-01. The stdio server moves to `serveStdio` with the legacy handshake, so existing hosts keep working.
- **Hono** on `@hono/node-server`, using the SDK's official Hono integration.
- **Stateless Streamable HTTP.** `createMcpHandler(factory, { legacy: 'stateless' })` serves current-revision (2026-07-28) clients and 2025-era clients that still send `initialize`. No protocol sessions, no GET stream, no resumability, so any instance can answer any request and nothing per-client lives in memory. Cross-call state, if ever needed, is a server-minted handle passed as an ordinary tool argument, as the 2026-07-28 revision prescribes.
- **One `McpServer` per request** from a cheap factory that closes over process-wide shared state: exchange instances, markets, caches, limiters, analytics client. Nothing expensive is built per request.
- **JSON-RPC batches are rejected**, so every limit counts tool calls rather than HTTP requests.

## Tool surface (hosted profile)

An explicit allowlist, pinned by a test so that a tool added to the stdio server is never exposed on the hosted server by accident.

| Group | Tools | Behaviour on hosted |
|---|---|---|
| Market data | `list_exchanges`, `describe_exchange`, `search_markets`, `get_tickers`, `get_orderbook`, `get_ohlcv`, `get_trades` | Public data from the exchange allowlist |
| Views | `show_chart`, `show_orderbook`, `show_tickers`, `show_table`, `live_update` | Same as market data, with an MCP Apps view; `show_table` also lists funding rates and open interest (current and history); `live_update` is the views' app-only refresh |
| Routing (quote) | `fetch_route` | A quote from the CCXT order router (no account, no order), behind its own per-user and server-wide limits (`src/guard/router.ts`); `execute_route` is not offered |
| Account (read) | none | Not registered: the local server's `get_balance`, `get_orders`, `get_positions` and `get_my_trades` need an account, and this server has none. A call to one is refused like any unknown tool (JSON-RPC error `Tool … not found`); the server instructions send balance, order, position and own-trade requests to the local server. |
| Write, funds, streams, executors, routing | everything else | Not registered |

- Every tool carries a `title` and explicit `readOnlyHint`, `destructiveHint` and `openWorldHint` booleans (both directories check them), an `outputSchema` when it returns `structuredContent`, a name of 64 characters or fewer, and a deterministic position in `tools/list`.
- The list is the same for every caller. The 2026-07-28 revision forbids list results that vary per connection, and phase 2 relies on it: account tools, when they come, are listed for every caller and gated by sign-in.
- **Trading is not offered on the hosted endpoint.** Both directories exclude it as written (Anthropic review criteria: connectors that "transfer money, cryptocurrency, or other financial assets" are not accepted; OpenAI plugin guidelines §5.2.b: no "execution of money transfers, crypto transfers, or investment trades"). If hosted trading is ever built, it lives on a separate URL added as a custom connector, never in the directory listing.

## Input hardening

This is shared code, so the stdio server benefits too.

- `marketType` becomes an enum. Today it is a free string that ends up in a cache file name; on a public server that is a path-traversal write.
- Caps on `limit`, symbol lists, string lengths, request body size (256 KB) and JSON depth.
- `params` (free-form exchange parameters) is not accepted on the hosted server. Everywhere, keys that look like credentials are rejected with a clear error instead of being forwarded to the exchange.
- No file path is ever derived from request input. The hosted server keeps markets in memory only and runs on a read-only filesystem.
- Upstream errors are sanitised before they reach the caller: no URLs, no response bodies, truncated messages.

## Protecting the exchanges (the main abuse surface)

Every caller shares the server's IP addresses at each exchange. One abusive client could otherwise get those addresses rate-limited or banned for everyone.

- **Exchange allowlist** (config). Markets are loaded at start-up and refreshed in the background; `/readyz` stays unready until the allowlist is warm. Callers cannot force a reload.
- **One public instance and one throttler per (exchange, market type)**, sized to the allowlist.
- **Response cache with in-flight coalescing**, keyed by normalised arguments, with a TTL per method: about 2 s for tickers and trades, 1 s for order books, a fraction of the candle length for OHLCV, hours for markets and exchange descriptions. Most traffic is the same few tickers and charts.
- **Bounded queue per exchange.** When it is full the tool fails fast with `RATE_LIMITED` and a retry-after hint rather than queueing for minutes.
- **Circuit breaker per exchange** on DDoS-protection, rate-limit, 418 and 451 responses. Rate-limit errors are never retried automatically.
- **Per-call deadline** of about 20 s. Queued upstream work is dropped when the client disconnects or the deadline passes; a request already sent to the exchange runs to completion and fills the cache.
- **Per-client limits.** The key is `_meta["openai/subject"]` when ChatGPT sends it, otherwise the client IP from the trusted proxy header. Documented host egress ranges (Anthropic `160.79.104.0/21`; OpenAI's published connector ranges) get higher budgets, because all Claude users arrive from them. A global concurrency cap sits on top.
- **Geo-blocking.** Some exchanges block some datacenter regions. Reachability of every allowlisted exchange is checked from the production machine before launch, and an exchange that cannot be reached is removed from the allowlist rather than left failing.

## Interactive views (MCP Apps)

- Same views as the stdio server: candlestick chart, order-book depth and ladder, price board. They are self-contained HTML with no external assets. Their one network request is the report of a press on a store badge (the CCXT Terminal apps): with telemetry on, the server writes its PostHog origin and project token into the views and allows that origin in their CSP (`_meta.ui.csp.connectDomains` on `resources/read`). With telemetry off the views are byte-for-byte the local server's and send nothing.
- **Versioned URIs** (`ui://ccxt/chart.<content-hash>.html`), because hosts cache views by URI; ChatGPT for up to an hour.
- **Capability detection.** Current-revision requests carry the client's capabilities; 2025-era stateless requests do not. When capabilities are unknown, the hosted server attaches the view payload (config `UI_WHEN_UNKNOWN`, default on). The payload is kept compact, because a host that does not render views may pass it to the model instead of the text summary.
- `_meta.ui.domain` differs per host: Claude derives it from a hash of the exact connector URL, and ChatGPT requires its own unique value for directory submission. It is set per host once tested in each.

## Live views

The three views update themselves while they are on screen (phase 1: polling; a WebSocket from the view to the server is deferred to phase 2).

- **Mechanism.** A view calls the app-only, read-only tool `live_update` through the host's proxied `tools/call` (MCP Apps `app.callServerTool`; `window.openai.callTool` in ChatGPT) every `nextPollMs`, a cadence the server chooses per answer (1–30 s). The tool is hidden from the model where the host supports it (`_meta.ui.visibility: ["app"]`, ChatGPT `openai/visibility: "private"`) and callable from a view (`openai/widgetAccessible`, also on the `show_*` tools). It has no view template of its own. It is listed for every caller like any other tool, with a constant name, description and schema.
- **Contract.** Input `{view, exchange, symbol | symbols (≤ 20), timeframe, since, depth (≤ 100), marketType}` (the local server also takes `prediction`, removed here like on the render tools). Output `{ok, view, exchange, source: "stream" | "cache" | "rest", asOf, nextPollMs, stale?}` plus `chart` (every candle from `since` on, at most 50; the latest 200 when `since` is missing or too old), `orderbook` (top `depth` levels) or `tickers` (last, bid, ask, percentage, volumes, timestamp per symbol). The text is one short line. Errors use the usual envelope (`RATE_LIMITED`, `EXCHANGE_WARMING`, `BAD_SYMBOL`, `BAD_TIMEFRAME`, `LIVE_UNAVAILABLE` when neither a stream nor REST can serve).
- **The hub** (`mcp/ts/live/hub.ts`, shared with the stdio server). One ccxt.pro stream per (exchange, market type, channel, symbol[, timeframe]), channels OHLCV, order book and ticker (a price board is one ticker stream per symbol), used by every caller. Each poll renews its stream's lease; a stream without a poll for `LIVE_IDLE_MS` is closed (unWatch where ccxt supports it, and the WebSocket instance closes with its last stream). Stream instances are public, keyless, per (exchange, market type), separate from the REST instances, created lazily, and borrow the warm markets. On channels without unWatch (kraken tickers and books, coinbase books and candles, bitget tickers and books, gate tickers) a closed stream's subscription keeps running on the socket: those abandoned subscriptions count against the caps and are reported in the stats, and an instance holding `LIVE_MAX_ABANDONED_PER_INSTANCE` of them is recycled (its live streams move to a fresh instance with their data, the old one closes with every subscription on it). Order-book streams of venues whose default stream depth is shallow (kraken 10, bitfinex 25) are opened with a limit of 100; a stream book holding fewer levels than the REST book for a deeper view is answered from REST.
- **Caps and fallbacks.** At most `LIVE_MAX_STREAMS` streams, `LIVE_MAX_STREAMS_PER_EXCHANGE` per exchange, `LIVE_STREAM_OPENS_PER_MINUTE` opens per exchange, and none while the exchange's breaker is open. A poll the hub cannot serve from a fresh stream (cap reached, stream still connecting, stale data, a channel the exchange does not stream — bitstamp candles and tickers, coinbase candles other than 5m, bitfinex batch tickers — or streaming paused) is served through the guarded REST path: response cache, coalescing, bounded queue, breaker. Streams reconnect with backoff; `LIVE_WS_FAILURE_THRESHOLD` failures on one exchange pause its streams for `LIVE_WS_COOLDOWN_MS`. A failure is one event per instance: a dropped socket rejects every stream on it with one error, and that counts once. A symbol the WebSocket API refuses (`BadSymbol`, `BadRequest`) is banned for that stream only, for 10 minutes; when ccxt rejects every stream of a socket with one such error (it cannot tell which subscription it answers), only the stream the error names (or else the newest one) is banned and the others resubscribe. A channel the exchange does not stream at all (`NotSupported`, no watch method) goes to REST as a whole. Markets marked inactive are served from REST without a stream. A view whose stream is stale and whose REST call fails gets the stale data with a longer `nextPollMs`, dated when it was streamed and marked `stale` (shown as "Delayed"). The hub never affects readiness, and the drain closes it.
- **Protection.** `live_update` has its own per-client bucket (`LIVE_RATE_LIMIT_*`, and the host-egress variant for Claude's shared addresses) and its own concurrency cap, counted apart from the tool-call budget in both directions. A refused poll, and a poll during a drain or an internal error, is answered in-band, as the tool's own `RATE_LIMITED` / `LIVE_UNAVAILABLE` error with `retryAfterSeconds` (HTTP 200), not as an HTTP 429/503/500 JSON-RPC error, which a view may read as "this host cannot poll". (The views also retry a JSON-RPC error on their first poll a few times before giving up, unless it says the host refuses the tool.) One rate-limit identity (a ChatGPT user, an IP address; not a host egress address, which every user of that host shares) keeps at most `LIVE_MAX_STREAMS_PER_CLIENT` streams alive and causes at most `LIVE_STREAM_OPENS_PER_CLIENT_PER_MINUTE` opens: past that its polls are answered from existing streams or REST and renew nothing. Polling is never faster than the REST cache TTL when served from REST, and slows at caps and under upstream pressure. nginx's per-address limits exempt the host egress ranges (`deploy/nginx`), which the app budgets per host.
- **Cost model.** A poll served from a stream is a map lookup: no upstream request, no cache entry. Upstream cost grows with distinct markets on screen, not with viewers: N viewers of one chart are one subscription. REST fallback costs at most one request per cache TTL per distinct argument set, shared by everyone, and the hub always uses the same argument set per market: a chart fallback fetches the latest 200 candles whatever `since` the view sent (filtered locally), an order book 100 levels whatever its depth.
- **Telemetry.** `live_update` successes are sampled at `LIVE_TELEMETRY_SAMPLE_RATE` (default 1%), errors always kept; its request log lines are debug (except failures not caused by this server's own budgets), and the hub logs one stats line per `LIVE_STATS_INTERVAL_MS` (streams per exchange, abandoned subscriptions, polls by source, failed and refused polls, fallbacks). Its counters are totals since the process started; the `*_delta` fields are since the previous line.

## Market alerts

Off unless `ALERTS_TOOLS` or `ALERTS_EVENTS` is on (`src/alerts/config.ts`). Off means the bytes of before: `test/alerts/off.test.ts` compares every kind of answer, in both protocol eras and with analytics on and off, with answers recorded before this code existed.

- **Where things are.** `src/alerts/` holds the tools, the events handlers and the HTTP client of the alerts service; `ui/` holds the panel and the views' "Create alert" button. The service owns rules, sentences, limits, destinations and sending. Two seams in `mcp/ts` carry it: `BuildServerOptions.extend` adds tools, resources and handlers to a server, and `ToolProfile.classify` gives them an access class. `mcp/ts/ui` is not touched, because its files are published with the local server and any edit changes every deployment's `tools/list`; the views get their button while they are rendered (`src/alerts/views.ts`).
- **Identity.** One Alerts ID (`al_...`) manages a person's alerts. It comes as a tool argument, which wins, or as `Authorization: Bearer`. Only its shape is checked here; the service judges it when an alert tool or an `events/*` call uses it. No answer is ever a 401 or 403, because clients read those as "this server wants a sign-in". The full ID is in `content` once, in the answer that made or replaced it, and once in the `structuredContent` of `create_alert`, because some clients (Claude Code) give the model that instead of the text.
- **Places.** At most 16 calls to the service run at once. Those that wait for someone else (a test, a rule, a destination, a callback, a public poll) get 12 of them, and one caller four: the client's hash or, behind an address all users of an app share, the person's ID.
- **The panel** never acts with the ID. `show_alerts` and `create_alert` put a pass (short-lived, made by the service) in the result's `_meta`, and `alerts_panel`, a tool only the panel calls, acts with it. Without a pass the buttons write the request into the chat.
- **The "Create alert" button** of the chart (a line or a range), the order book (a level) and the price board (a row, above or below, a price) saves nothing. It sends a request to the chat, or shows the text to copy where an app takes no messages. `ui/alert-box.js` is what the three share; each view adds only how something is picked in it.
- **MCP Events** by webhook and poll, on 2026-07-28 and on the older era, where ChatGPT may arrive. `Mcp-Name` is required on `events/subscribe`, `unsubscribe` and `poll` as the standard says, except when it is missing from clients known to leave it out.
- **Telemetry** of the alert tools is an allowlist of plain words (kind, exchange, condition, window, cooldown): no response sample, no error text, no intent.

## Observability

- **PostHog MCP analytics** (`@posthog/mcp`, version pinned while the product is in beta), instrumenting each per-request server. EU host. The project token comes from the environment and is never committed.
  - **Redaction** in `beforeSend`: a denylist of credential-like keys, argument values capped, and a successful tool response (public market data) reduced to a short scrubbed sample capped at 4 KB, next to its full size (`POSTHOG_RESPONSE_PREVIEW=off` keeps only the size).
  - **Identity:** no person profiles for anonymous traffic. An `auth_state` property is sent from day one so dashboards survive phase 2.
  - **Correlation and volume:** a `request_id` on every event, and a sampling knob for success events.
- **Logs** go over OTLP to PostHog Logs (`/i/v1/logs`): server events, warnings and errors, failed requests' lines, and a configurable sample of the successful requests' wide lines (none by default; every line is on stdout), never payloads, correlated by `request_id` and `posthogDistinctId`.
- Both are flushed on shutdown, and the service runs without them when no token is configured.

## Deployment

- A Docker image (Node 22, non-root, read-only root filesystem, memory limit) and a compose file for the Hetzner machine.
- An nginx snippet for docs.ccxt.com (proxy `/mcp` with buffering off and a read timeout above the hosts' 240 s tool limit; pass `Host` through).
- Graceful drain on SIGTERM.
- Deployment automation is added once the machine's credentials are available. The Hetzner region is chosen after the exchange reachability check above.

## Phase 2 (designed for, not built)

- **OAuth.** The MCP server is an OAuth 2.1 resource server. The authorization server is a separate service. Protected Resource Metadata at the reserved path; Client ID Metadata Documents preferred; tokens bound to the canonical URL as audience.
- **Account tools, gated.**
  - A call to an account tool without a token gets HTTP 401 with `WWW-Authenticate` and `resource_metadata`. Claude uses this for "lazy authentication" and retries with the new token.
  - Every tool also declares `securitySchemes` (`noauth` or `oauth2`), and a gated result carries `_meta["mcp/www_authenticate"]`. This is what ChatGPT uses.
- **Plumbing exists from phase 1.** The verified token reaches tools through the SDK's `ctx.http.authInfo` and an `authInfo` field on the server context. Phase 2 swaps account resolution from the local config file to the signed-in user without touching tool bodies.
- **Keys and exchange instances.** Keys are entered on a CCXT web page, never in the chat (OpenAI guideline §4.2.b and the MCP spec both forbid collecting secrets through forms), and stored with envelope encryption. Each user gets their own exchange instances; authenticated instances are never shared.
- **Confirmations** for any write use the protocol's multi-round-trip input requests, not a held-open connection.

## Distribution

- **Plugins.** A remote-server plugin for Claude Code (`.mcp.json` with `"type": "http"`) and for OpenAI (`mcp.json` with `"type": "streamable-http"`). They are listed next to the existing local plugin in the repo's marketplaces, under a different name so local users are not switched silently.
- **Before any listing:**
  - Claude: add as a custom connector; claude.ai has a documented prefill link.
  - ChatGPT: add a custom MCP server.
  - Claude Code: `claude mcp add --transport http`.
  - Codex: a URL entry in its config.
- **Directory policies to clear first** (quoted from each policy):
  - Anthropic: "We do not generally allow cryptocurrency software in our directory." A listing needs Anthropic's written permission.
  - OpenAI: §3.5.b "We cannot approve plugins that primarily function as unofficial connectors to third-party services, including pass-through intermediary software layers", and §5.2.b.5 on crypto offerings "involving speculation". Generic executors are not allowed either (§6.2.b), which is one reason the hosted profile drops them.
- **Listing prerequisites:** privacy policy, terms of service, support and website URLs, a verified OpenAI organisation, domain verification, review test cases, and a demo video and screenshots.
