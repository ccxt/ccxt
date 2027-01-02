# CCXT MCP Server

CCXT ships an official **MCP (Model Context Protocol) server** so AI agents — Claude, ChatGPT, Claude Code, Codex, Cursor, VS Code, Windsurf, and any other MCP host — can use the unified CCXT API. It comes in two forms that share one codebase:

| | Hosted server | Local server |
|---|---|---|
| How | Install the `ccxt` plugin, or add the URL `https://mcp.ccxt.com/mcp` to your assistant | Install the `ccxt-local` plugin, or run `npx -y ccxt-mcp` on your own computer (Node.js ≥ 20) |
| Data | Public market data from a curated set of major exchanges, with interactive charts | Public data on 100+ exchanges and prediction markets, plus balances, orders, positions and opt‑in trading |
| Keys | None accepted | Stay on your machine, never visible to the model |
| Works in | Claude (web, desktop, mobile), ChatGPT, Claude Code, Codex, Cursor, VS Code and any host that can add a remote MCP server | Hosts that run local (stdio) MCP servers: Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, … |

- npm package: [`ccxt-mcp`](https://www.npmjs.com/package/ccxt-mcp)
- Source: [github.com/ccxt/ccxt/tree/master/mcp](https://github.com/ccxt/ccxt/tree/master/mcp) (hosted server: [`mcp/hosted`](https://github.com/ccxt/ccxt/tree/master/mcp/hosted))
- Plugins for Claude, ChatGPT and Codex: [github.com/ccxt/ccxt-plugins](https://github.com/ccxt/ccxt-plugins). A plugin adds the server plus skills: how to use the server and, in the `ccxt` plugin, how to write code with the CCXT library in each language.

In Claude Code, for example, pick one:

```bash
claude plugin install ccxt --marketplace ccxt/ccxt-plugins         # hosted: public data, nothing to install
claude plugin install ccxt-local --marketplace ccxt/ccxt-plugins   # local: accounts and trading
```

`--marketplace` needs Claude Code 2.1.292 or later. On older versions, run `claude plugin marketplace add ccxt/ccxt-plugins` first, then `claude plugin install ccxt@ccxt` (or `ccxt-local@ccxt`).

## Security model (read this first)

This section is about the **local** server, the only one that ever handles API keys. The [hosted server](#hosted-server-no-install) accepts no keys and has no accounts.

Your API keys stay on your machine, and the model never sees them:

- The server runs **locally over stdio**. A local server is the only way to hold user keys without a hosted service becoming a custodian.
- Credentials are **never tool parameters**. No tool schema accepts a key, so neither the model nor a prompt‑injected page can supply, request, or change them. Tools reference accounts by a **name** you choose (e.g. `binance-main`).
- Keys leave the process only inside signed HTTPS requests to the exchange itself — exactly like any trading bot.
- Every tool result, error, and log line passes a **redaction filter** holding your loaded secret values, so a secret can never appear in the conversation.
- **Capability tiers are opt‑in and file‑owned.** Out of the box the server serves public market data only. Configuring an account enables private reads. Trading, withdrawals/transfers, and raw endpoints must each be enabled per account **in the config file** — there is no tool that edits config, so a conversation can never grant itself permissions. The tools are *listed* by default (so the model can discover them and, when one isn't configured, return a clear "add an account" error the assistant relays to you), but **execution is always gated at the account** — calling a write tool without a configured, tier‑enabled account just errors. Set `"settings": { "hideDisabledTools": true }` to hide unconfigured tiers from the tool list entirely (a leaner, deliberately read‑only deployment).
- Order‑placing tools are **previewed and confirmed**, validated against market limits and your notional caps, and journaled to an append‑only audit log.

Recommended exchange‑side backstops (they hold even if your machine is compromised): create API keys with **withdrawal permission disabled** and an **IP allowlist**.

## Install

### Hosted server (no install)

The hosted server is a public, read‑only MCP endpoint run by CCXT:

```
https://mcp.ccxt.com/mcp
```

Install the CCXT plugin, or add that URL to your assistant, and ask for prices, order books, candles, trades or a chart. There is nothing to install, no sign‑in and no API key. It speaks MCP over Streamable HTTP and is stateless. The earlier address, `https://docs.ccxt.com/mcp`, keeps working.

**Status: phase 1.** Public market data only. Signing in to use your own exchange accounts through the hosted server is planned for a later phase. Until then, account data and trading need the [local server](#local-server).

#### Claude (web and desktop)

There are two ways to add it. Both connect to the same server.

**Plugin (paid plans).** The CCXT plugin adds the connector plus skills that tell Claude how to use it and how to write CCXT code. Go to **Customize > Plugins**, select **Add**, then **Add marketplace**, and enter `ccxt/ccxt-plugins`. Add **CCXT**, then connect it on the plugin's **Connectors** tab. On Team and Enterprise, an Owner can add the marketplace for everyone under **Organization settings > Plugins & skills > Add > Sync from GitHub**.

**Connector (every plan, including Free).**

- **One click:** open [this link](https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=CCXT&connectorUrl=https%3A%2F%2Fmcp.ccxt.com%2Fmcp). claude.ai opens the **Add custom connector** dialog with the name and URL filled in. Review them, then add the connector. The link only fills in the form; nothing is added until you confirm.
- **By hand:** go to [Customize > Connectors](https://claude.ai/customize/connectors), select **Add**, then **Add custom connector**. Enter the name `CCXT` and the URL `https://mcp.ccxt.com/mcp`, click **Continue**, choose **No sign-in** under **Authentication** (or keep the option marked **Detected**), then click **Add**.
- Custom connectors work on the Free, Pro, Max, Ultra, Team and Enterprise plans. The Free plan allows one custom connector.
- **Team and Enterprise:** an Owner adds the connector for the organization under [Organization settings > Connectors](https://claude.ai/admin-settings/connectors): **Add**, then **Custom**, then **Web** if asked. Members then find it in their connectors, labelled as custom. Owners can also use the [admin version of the prefilled link](https://claude.ai/admin-settings/connectors?modal=add-custom-connector&connectorName=CCXT&connectorUrl=https%3A%2F%2Fmcp.ccxt.com%2Fmcp).
- Turn the connector on or off for a conversation from the **+** button in the chat, under **Connectors**.
- **Stop the approval prompts:** every tool on this server is read-only (it marks them `readOnlyHint: true`), but whether Claude asks before a call is your setting, not the server's. Open [Customize > Connectors](https://claude.ai/customize/connectors/yours), select **CCXT**, and under **Tool permissions** set the group to **Always allow**. You can also pick **Always allow** in the first approval prompt of a chat. An organization's connector restrictions, where an Owner has set them, still apply.
- Claude shows custom connectors as unverified services. CCXT is not listed in the Claude directory yet.

Sources: [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/add-unlisted), [install links](https://claude.com/docs/connectors/building/directory-vs-custom).

#### Claude mobile

A connector added on the web or desktop is available in your conversations on mobile too ([Claude docs](https://claude.com/docs/connectors/getting-started)). Add it on the web first. Adding a custom connector from inside the mobile app is not described in Claude's documentation. Claude's help center lists MCP Apps (the interactive views) as available in the Claude iOS and Android apps.

#### Claude Code (hosted)

Install the plugin, which adds the server plus skills that teach Claude how to use it and how to write code with the CCXT library:

```bash
claude plugin install ccxt --marketplace ccxt/ccxt-plugins
```

`--marketplace` needs Claude Code 2.1.292 or later. On older versions, or inside a session, add the marketplace first: `claude plugin marketplace add ccxt/ccxt-plugins` then `claude plugin install ccxt@ccxt` (in a session: `/plugin marketplace add ccxt/ccxt-plugins`, then `/plugin install ccxt@ccxt`). Or add only the server:

```bash
claude mcp add --transport http ccxt https://mcp.ccxt.com/mcp
```

If you already use the local server under the name `ccxt`, give this one another name, such as `ccxt-hosted`.

Claude Code asks before each MCP tool call until you allow the server. A plugin cannot pre-approve its own tools, so add the rule yourself, in `~/.claude/settings.json` (all projects) or a project's `.claude/settings.json`, or with `/permissions`:

```json
{ "permissions": { "allow": [ "mcp__plugin_ccxt_ccxt__*", "mcp__ccxt__*" ] } }
```

The first rule covers the `ccxt` plugin, the second `claude mcp add ... ccxt` (use your server name if you chose another). Every hosted tool is read-only, so this allows no writes.

The same marketplace also has the local server's plugin, `ccxt-local` ([below](#claude-code)). Claude Code is a terminal: it shows the text summaries, not the interactive views.

#### ChatGPT (web)

Open the [CCXT plugin page](https://chatgpt.com/plugins/plugin_asdk_app_6b0ef7cb35bc8191a88d0ee7308f6980) and install it. In a conversation, type `@` and select the plugin.

If the page doesn't show CCXT, for example because the plugin isn't available on your plan, region or workspace, add the server yourself:

1. Go to [ChatGPT Plugins](https://chatgpt.com/plugins).
2. Select the plus button, then **Add custom MCP server**.
3. Enter the name `CCXT`. Under **Connection**, enter the **Server URL** `https://mcp.ccxt.com/mcp`.
4. Choose **No authentication**.
5. Read the risk warning and select **I understand and want to continue**.
6. Select **Create as a plugin**, then install the plugin from your personal plugins.
7. In a conversation, type `@` and select the plugin.

"Workspace permissions and security restrictions, including Lockdown, apply to adding and using custom MCP servers": on a business workspace, an admin may have to allow it. Once installed, the plugin is also available in the ChatGPT mobile app. ChatGPT renders the interactive views. Source: [Add custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server).

#### ChatGPT desktop app, Codex CLI and the Codex IDE extension

These three share one configuration. The plugin adds the server plus the usage skill:

```bash
codex plugin marketplace add ccxt/ccxt-plugins
```

```bash
codex plugin add ccxt@ccxt
```

Then restart the ChatGPT desktop app. On a ChatGPT workspace, an admin can import the marketplace for everyone under **Admin > Plugins > Add > Import marketplace** with `https://github.com/ccxt/ccxt-plugins`. *The plugin route has not been checked with a real ChatGPT desktop or Codex install yet.*

Or add only the server ([OpenAI docs](https://learn.chatgpt.com/docs/extend/mcp)):

- **ChatGPT desktop app:** open **Settings**, then **MCP servers**. Select **Add server**, enter the name `ccxt`, choose **Streamable HTTP** and enter `https://mcp.ccxt.com/mcp`. Save, then select **Restart**.
- **Codex IDE extension:** the gear menu, then **MCP servers**, then the same steps. Finish with **Restart extension**.
- **Codex CLI:** add to `~/.codex/config.toml`, or to `.codex/config.toml` in a trusted project:

  ```toml
  [mcp_servers.ccxt]
  url = "https://mcp.ccxt.com/mcp"
  ```

  Run `codex mcp list` to check it.

#### Cursor (hosted)

`~/.cursor/mcp.json` (every project) or `.cursor/mcp.json` (one project):

```json
{ "mcpServers": { "ccxt": { "url": "https://mcp.ccxt.com/mcp" } } }
```

#### VS Code (hosted)

Run **MCP: Add Server** from the Command Palette, or add to `.vscode/mcp.json`:

```json
{ "servers": { "ccxt": { "type": "http", "url": "https://mcp.ccxt.com/mcp" } } }
```

VS Code lists MCP Apps as "Interactive results (Experimental)".

#### Gemini CLI

```bash
gemini mcp add --transport http ccxt https://mcp.ccxt.com/mcp
```

#### Other hosts

Any MCP host that can add a remote server over Streamable HTTP works. Use the URL `https://mcp.ccxt.com/mcp`, with no headers and no authentication.

#### What works on the hosted server

- **Market data:** `list_exchanges` (which exchanges are served), `describe_exchange`, `search_markets`, `get_tickers`, `get_orderbook`, `get_ohlcv`, `get_trades`.
- **Interactive views:** `show_chart`, `show_orderbook` and `show_tickers`. They render in hosts that support [MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps), such as Claude and ChatGPT; other hosts get a text summary. [Tools](#tools) describes them.
- **Live views:** where the host lets a view call tools, an open chart, order book or price board keeps itself up to date: about every 2 seconds from a shared exchange stream ("Live"), or every 5 seconds or more when the server falls back to REST ("Delayed"). It pauses while the view is hidden or off screen and after 10 minutes without activity. Elsewhere the view stays a snapshot with a Refresh button, as does a chart of a past window (one that ends more than two candles ago) or a view rendered with exchange-specific `params`. The views poll an app‑only tool, `live_update`, which the assistant does not call.
- **Best route:** `fetch_route` asks the CCXT order router for the best way to convert one asset into another at a given size across exchanges ("where should I buy 1 BTC?"). It is a quote, not an order; executing it needs the local server. Route quotes have their own per-user limit on the hosted server.
- **Exchanges:** a curated set of major exchanges. Ask the assistant to run `list_exchanges` for the current list. Every exchange is available on the local server.

#### What does not

- **Account data:** balances, orders, positions and your own trades. The hosted server has no accounts and does not list `get_balance`, `get_orders`, `get_positions` or `get_my_trades`; the assistant points you to the [local server](#local-server) instead.
- **Trading and transfers:** not offered on the hosted server. Use the [local server](#local-server), where trading is opt‑in per account.
- **Not on the hosted server:** WebSocket streams (`watch_*`), prediction markets, executing a route (`execute_route`), generic method calls (`call_read_method`, `call_implicit_get`) and free‑form exchange `params`.

#### Limits

- **Shared and rate‑limited.** Every request reaches the exchanges from CCXT's servers, so each client has a per‑minute budget, and each exchange has a bounded queue and a circuit breaker. When a limit is hit, the tool returns `RATE_LIMITED` or `EXCHANGE_UNAVAILABLE` with `retryAfterSeconds`. Wait that long before retrying. The current defaults are in [`mcp/hosted/src/config.ts`](https://github.com/ccxt/ccxt/blob/master/mcp/hosted/src/config.ts) and may change.
- **Data freshness.** Identical requests are answered from a short‑lived cache: order books for 1 second, tickers and trades for 2 seconds, candles for a tenth of the candle length (between 2 and 60 seconds). Market lists are refreshed in the background every few hours.
- **Time limit.** Each tool call has a deadline of about 20 seconds.
- **Result size.** Results are capped and paginated to fit host limits, as on the local server.

#### Privacy

The hosted server receives the tool calls your assistant makes (tool names and arguments such as exchange, symbol and timeframe), never your conversation. It accepts no credentials. It records anonymous usage analytics and request logs in PostHog (EU region):

- no IP addresses, only a code derived from them that changes daily;
- no person profiles;
- only a shortened sample of the public market data it returns, to debug and improve the tools (no personal data).

With analytics on, each tool call can also carry a one‑line reason written by the assistant. The full list of what is recorded and what is not is in [`mcp/hosted/src/telemetry/README.md`](https://github.com/ccxt/ccxt/blob/master/mcp/hosted/src/telemetry/README.md). The local server sends CCXT nothing.

### Local server

Requires Node.js ≥ 20. The server runs with `npx -y ccxt-mcp` — no global install needed. Add it to your MCP host with one of the snippets below.

#### Claude Code

Install the `ccxt-local` plugin, which runs the server and adds its usage skill:

```bash
claude plugin install ccxt-local --marketplace ccxt/ccxt-plugins
```

On Claude Code older than 2.1.292: `claude plugin marketplace add ccxt/ccxt-plugins`, then `claude plugin install ccxt-local@ccxt`. Or add only the server:

```bash
claude mcp add ccxt -- npx -y ccxt-mcp
```

The permission rule for the plugin's tools is `mcp__plugin_ccxt-local_ccxt__*`. Allow by name only the tools you want to run without asking: the local server can trade on accounts where you enabled it.

Or per‑project via a committed `.mcp.json` (safe to commit — it contains no secrets):

```json
{ "mcpServers": { "ccxt": { "command": "npx", "args": ["-y", "ccxt-mcp"] } } }
```

#### Claude Desktop

**Easiest — one‑click bundle:** download [`ccxt-mcp.mcpb`](https://github.com/ccxt/ccxt/releases/download/ccxt-mcp-latest/ccxt-mcp.mcpb) and open it (Settings → Extensions → drag it in, or double‑click). The installer shows a form where you can enter up to **three exchanges'** keys (and point at a config file for more); keys are stored in your OS keychain, never seen by the model.

```bash
curl -L -o ccxt-mcp.mcpb https://github.com/ccxt/ccxt/releases/download/ccxt-mcp-latest/ccxt-mcp.mcpb
```

**Or via JSON** — add to `claude_desktop_config.json` (Settings → Developer → Edit Config), then restart:

```json
{ "mcpServers": { "ccxt": { "command": "npx", "args": ["-y", "ccxt-mcp"] } } }
```

#### Cursor

`~/.cursor/mcp.json` (global) or `.cursor/mcp.json` (per project):

```json
{ "mcpServers": { "ccxt": { "command": "npx", "args": ["-y", "ccxt-mcp"] } } }
```

#### VS Code

`.vscode/mcp.json` — VS Code's `inputs` mechanism stores values in **encrypted secret storage**, the best option for keys among the JSON‑config hosts:

```json
{
  "inputs": [
    { "id": "binance-key", "type": "promptString", "password": true, "description": "Binance API key" },
    { "id": "binance-secret", "type": "promptString", "password": true, "description": "Binance API secret" }
  ],
  "servers": {
    "ccxt": {
      "command": "npx", "args": ["-y", "ccxt-mcp"],
      "env": { "BINANCE_APIKEY": "${input:binance-key}", "BINANCE_SECRET": "${input:binance-secret}" }
    }
  }
}
```

#### Windsurf

`~/.codeium/windsurf/mcp_config.json` — same `mcpServers` shape as Claude Desktop; `${env:VAR}` interpolation is supported.

## Configuration

With no configuration the server serves **public market data on every exchange** — that alone is a useful install (prices, order books, candles, market search, prediction‑market events).

To add accounts, create the config file (its path is reported by the `get_safety_status` tool):

- macOS: `~/Library/Application Support/ccxt-mcp/config.json`
- Linux: `~/.config/ccxt-mcp/config.json`
- Windows: `%APPDATA%\ccxt-mcp\config.json`
- Or point the `CCXT_MCP_CONFIG` environment variable at any path (a legacy per‑exchange `keys.local.json` shape also loads).

```jsonc
{
  "accounts": {
    "binance-testnet": {
      "exchange": "binance",
      "apiKey": "…",
      "secret": "…",
      "sandbox": true,          // testnet — recommended first stop
      "trading": true           // "true" enables SANDBOX/DEMO trading only
    },
    "binance-main": {
      "exchange": "binance",
      "apiKey": "…",
      "secret": "…",
      "trading": "live",        // live trading requires the explicit string "live"…
      "maxOrderValue": 250,     // …and a per-order USD cap you author (null = opt out)
      "maxDailyValue": 1000,    // optional rolling-24h cap
      "allowedSymbols": ["BTC/USDT", "ETH/*"],  // optional strict allowlist
      "confirm": "live"         // always | live (default) | never
    },
    "okx-main": {
      "exchange": "okx",
      "apiKey": "…",
      "secret": "…",
      "password": "…"          // OKX / KuCoin / Bitget also require the API passphrase
    },
    "polymarket-main": {
      "exchange": "polymarket",
      "walletAddress": "0x…",   // wallet-based venues (DEXes, prediction markets) use a key pair
      "privateKey": "0x…"
    }
  }
}
```

Account fields accept any credential from the exchange's `requiredCredentials` (`apiKey`, `secret`, `password`, `uid`, `walletAddress`, `privateKey`, …), plus `sandbox`/`demo`, `defaultType`, `options` (CCXT constructor options), `prediction: true` (for exchanges that exist in both the crypto and prediction namespaces, e.g. hyperliquid), and the safety switches below. `chmod 600` the file; the server warns otherwise (or refuses with `"settings": { "strictPermissions": true }`).

### Which credentials does each exchange need?

Each account names its own `exchange` and carries **that exchange's** credentials, so a multi‑exchange setup is just several entries side by side — each with the fields that venue requires:

| Exchange | Credential fields to set |
|---|---|
| Most CEXs — Binance, Bybit, Kraken, Gate, MEXC… | `apiKey`, `secret` |
| OKX, KuCoin, Bitget | `apiKey`, `secret`, `password` (the API **passphrase** you chose when creating the key) |
| Wallet‑based — Hyperliquid, Polymarket, Limitless, other DEX / prediction venues | `walletAddress`, `privateKey` |

The config field names are exactly the credential names — set only the fields a venue needs and omit the rest. **Not sure what a given exchange takes?** Ask the agent to run **`describe_exchange`** for it: the `requiredCredentials` field lists precisely which of `apiKey` / `secret` / `password` / `uid` / `walletAddress` / `privateKey` / `token` / `twofa` to provide. (Credentials only ever live in this file — no tool accepts or returns them.)

Environment variables work too: `<EXCHANGEID>_<CREDENTIAL>` (e.g. `BINANCE_APIKEY`, `OKX_PASSWORD`) fill missing credentials on a configured account, and the `CCXT_MCP_EXCHANGE` / `CCXT_MCP_APIKEY` / `CCXT_MCP_SECRET` / `CCXT_MCP_SANDBOX` / `CCXT_MCP_TRADING` set defines a single account named `default` (add `_2`, `_3` — `CCXT_MCP_EXCHANGE_2` … — for more). The `accounts` map holds as many exchanges as you want.

**Zero‑config env keys (ccxt `--loadKeys` parity).** Set `"settings": { "loadEnvKeys": true }` (or `CCXT_MCP_LOAD_ENV_KEYS=true`) and the server auto‑registers an account for every exchange whose keys are already in the environment as `<EXCHANGEID>_APIKEY`/`_SECRET` (or `_WALLETADDRESS`/`_PRIVATEKEY`) — e.g. `BINANCE_APIKEY`+`BINANCE_SECRET` → a `binance` account, no config file needed. These accounts are **read‑only** unless you also set the global `CCXT_MCP_SANDBOX`/`CCXT_MCP_TRADING` toggles (which enable sandbox trading only — live trading is never auto‑armed from ambient env vars). It's **off by default**, so keys sitting in your shell for other tools are never silently activated.

**Claude Desktop (`.mcpb` bundle):** the install form takes **up to three exchanges** inline (each with its key/secret, plus an optional passphrase for OKX/KuCoin/Bitget) and global **Sandbox**, **Demo trading** and "allow orders" toggles. Pick **Sandbox** for testnet keys or **Demo trading** for demo‑portal keys (e.g. Binance `demo.binance.com`) — one or the other, not both. For a fourth exchange, a wallet‑based venue (`walletAddress`/`privateKey`), or live trading/withdrawals, set the **Config file** field to a `config.json` with an `accounts` map (as above), or create it at the default path and leave the form blank — the file merges with the inline exchanges.

### Capability tiers

| Tier | Enables | Switch | Default |
|---|---|---|---|
| market | tickers, order books, OHLCV, trades, market search, prediction events, read‑only raw GET endpoints | — | **on** |
| read | balances, orders, own trades, positions | an account with credentials exists | on when configured |
| trading | create/edit/cancel orders, leverage, margin, position ops | per‑account `"trading": true` (sandbox/demo) or `"live"` | **off** |
| funds | withdraw, internal transfer, deposit addresses | per‑account `"funds": true` or `"live"` | **off** |
| implicitWrites | raw POST/PUT/DELETE endpoints (anything exchange‑specific, incl. key management) | per‑account `"implicitWrites": true` | **off** |

`"trading": true` deliberately works **only** on sandbox/demo accounts; live trading requires typing `"trading": "live"` *and* deciding a `maxOrderValue` (a number, or explicitly `null` to opt out). The same pattern applies to `funds` with `maxTransferValue`. Activating a tier is your responsibility — the server's job is honest gates, confirmation, and the audit journal (`<cache-dir>/ccxt-mcp/journal/`).

## Tools

The model discovers these from the server; you don't call them directly.

- **market** — `list_exchanges`, `describe_exchange`, `describe_method` (search method signatures, per‑exchange params and doc links), `search_markets`, `get_tickers`, `get_orderbook`, `get_ohlcv`, `get_trades`, `search_events` (prediction markets), `call_read_method` (any unified `fetch*`/`load*` — structurally read‑only), `call_implicit_get` (raw GET endpoints), `get_safety_status`, `fetch_route` (best execution route for converting an asset at a given size across ~50 exchanges, via the [CCXT order router](https://docs.ccxt.com/router/) — a quote, no keys needed).
- **views (MCP Apps)** — `show_chart` (candlestick + volume chart), `show_orderbook` (depth chart + bid/ask ladder), `show_tickers` (sortable 24h price board). Hosts that support [MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps) render an interactive view inside the chat; the model only gets a compact summary, and `meta.ui` says whether a view was shown. `CCXT_MCP_UI=auto|always|off` overrides the host detection, and `CCXT_MCP_TOOLS=core` lists only the essential tools on hosts that cap the size of tool definitions.
- **live (WebSocket)** — `watch_subscribe` opens a background ccxt.pro stream; `watch_read` returns fresh data. **State** streams are snapshots of "what is X right now" — `watchTicker(s)`, `watchOrderBook(ForSymbols)`, `watchOHLCV`, `watchBalance`, `watchPositions`, `watchBidsAsks`, `watchMarkPrice(s)`: the server merges live updates into the **full current set**, so `watch_read` always returns every subscribed symbol in `latest`, never just the one that last ticked. **Event** streams are logs of discrete events — `watchTrades` and the private `watchOrders`/`watchMyTrades`/`watch(My)Liquidations` (private ones need an account): `watch_read` returns new items oldest‑first in `events` with a cursor. Set `waitForChange: true` on `watch_read` to **block until the next update** (or timeout) instead of polling — the efficient way to wait for a fill or a position change. `watch_unsubscribe` stops it; `watch_list` shows active streams. The long‑lived server holds the socket so the agent always has fresh data; idle streams auto‑stop after 10 minutes.
- **read** — `list_accounts`, `get_balance`, `get_orders`, `get_my_trades`, `get_positions`.
- **`search_markets` paging** — full market rows by default (max 100 per call); pass `fields` (e.g. `["symbol"]`) for compact rows and a max of up to 1000, so listing every USDT‑settled swap on okx takes one call. `meta` always has `returned`/`available`/`offset`/`hasMore`, plus `nextOffset` when there is more, `limitClamped` when the limit was reduced, and `marketTypes` when nothing matched (e.g. `type: "perpetual"` points at `"swap"`).
- **trading** — `create_order`, `edit_order`, `cancel_order`, `cancel_all_orders`, `set_leverage`, `set_margin_mode`, `call_write_method`, `execute_route` (executes a `fetch_route` result across your accounts; each order is still bound by the account's caps and confirmation).
- **funds** — `withdraw`, `transfer`, `get_deposit_address`. **implicitWrites** — `call_implicit_write`.

Every list result is capped and paginated to fit host context limits (with in‑band truncation notices), and the raw `info` payload is stripped by default. Symbols are unified CCXT symbols (`BTC/USDT` spot, `BTC/USDT:USDT` swap); resolve them with `search_markets`. Prediction exchanges use the same tools with outcome handles (from `search_events`) in the symbol position, priced 0–1.

## Prediction markets

The prediction‑market exchanges (Polymarket, Kalshi, Limitless, Myriad, and Hyperliquid) are first‑class. Ask the model to find an event with `search_events`, then read or trade its outcomes with the ordinary market and trading tools — the outcome handle goes in the symbol position, and prices are probabilities between 0 and 1.

## Troubleshooting

- **"Trading is not enabled for account …"** — edit the config file (see tiers above). This is not something the conversation can change.
- **AUTH_FAILED / "Invalid API-key" on a sandbox account** — testnet keys come from the exchange's testnet portal, not your live account (and vice versa). Note **sandbox ≠ demo**: some exchanges (e.g. Binance) run a separate *demo‑trading* environment on a different host — those keys need `"demo": true` (or `CCXT_MCP_DEMO=true`, or the **Demo trading** toggle in the `.mcpb` form), not `sandbox`. Binance's futures testnet is deprecated; use demo trading instead.
- **HTTP 451 / geo‑blocks** — some exchanges block cloud/VPN/US IPs; set a proxy via account `options` if needed.
- **Slow first call on a big exchange** — the initial `loadMarkets()` can take a few seconds; it is cached on disk for 24h afterwards.
- Run `npx @modelcontextprotocol/inspector npx -y ccxt-mcp` to open an interactive tool console.

## See also

- [CLI](CLI.md) — the command‑line interface, for the same unified API from a terminal or shell script.
- [Manual](Manual.md) — the full unified API reference.
- [Model Context Protocol](https://modelcontextprotocol.io/) — the open standard this server implements.
