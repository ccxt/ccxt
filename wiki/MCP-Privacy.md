# Privacy Policy for CCXT Hosted MCP

This policy covers the hosted CCXT MCP service at `https://mcp.ccxt.com/mcp`, operated by the CCXT team ("CCXT", "we"). The service provides public cryptocurrency market data and optional price alerts. It requires no CCXT account or exchange API key.

*Effective 31 December 2026*

It does not cover the CCXT library or the local CCXT MCP server ([`ccxt-mcp`](https://www.npmjs.com/package/ccxt-mcp) on npm), which runs on your own computer and sends us nothing.

## What we receive and why

When your assistant calls a CCXT tool, we receive the tool name and the arguments it sends, such as the exchange, trading pair, and candle interval. We use this information to answer the request.

Our infrastructure also processes request metadata for reliability, security, and rate limiting:

- the assistant's client name and version, its HTTP User-Agent, and the protocol version;
- your IP address, which is used in memory for rate limiting and is not written to our analytics or request logs;
- for ChatGPT, the anonymised user identifier that ChatGPT attaches for rate limiting;
- the time, duration, and outcome of each request, including an error code and a short error message when a request fails;
- for market data tools, a one-line reason for each call, written by the assistant, which can paraphrase what you asked;
- for market data tools, a shortened sample of the public market data returned for each call (a few entries of each list, at most 4 KB, with anything that looks like a credential removed), and the size of the full result, to debug and improve the tools. It contains no personal data.

To count distinct clients and detect abuse without identifying anyone, we derive a short code from your IP address (or the ChatGPT identifier), a secret key, and the current date. The code changes every day. The IP address and the ChatGPT identifier themselves are not recorded.

We do not receive your conversation with the assistant. We do not record the full market data we return, only the shortened sample described above. We do not build person profiles, use the data for advertising, or sell it.

Please avoid sending credentials or personal information in tool inputs. The service does not accept exchange API keys or passwords. Values we recognise as credentials are removed from what we record, but that removal is best effort.

## If you use price alerts

Alerts work while your chat is closed, so we have to store them. This happens only when you ask your assistant to save an alert or to connect a place for messages.

We store:

- **your alerts:** the market, the condition, the level, and the note if you add one;
- **where to send messages:** the address of your webhook, Discord or Slack channel or Claude task, or the identifier of your Telegram chat, and for a group its name. Addresses, chat identifiers and their secrets are encrypted in our database;
- **a fingerprint of your Alerts ID,** and when it was last used. We do not store the ID itself, so we cannot look it up for you;
- **what was sent:** which alert fired, when, and whether the message arrived.

If you connect Telegram, Telegram gives our bot your chat identifier and the messages you send to the bot. We use them only to connect, stop and answer, and do not store the text.

If an app such as ChatGPT or Claude Code subscribes to alerts for you, we store the subscription and the address that the app gives us, until it ends.

We do not use your alerts to trade, and we do not sell them or show them to others. Anyone who has your Alerts ID can see, change and delete your alerts, so treat it like a password.

## Who receives data

- **Hosting and infrastructure providers.** They process the requests and logs described above to operate the service.
- **PostHog.** Our analytics and logging provider receives, in its EU cloud, one event per tool call (the tool name, its cleaned arguments, the assistant-written reason, the duration and outcome, the client name and version, the User-Agent, and the daily code described above) and our request logs. For alerts it receives counts and categories, such as the kind of alert, the exchange, the best-known coins by name, and whether a message arrived. It does not receive your levels, notes, addresses or Alerts ID. It receives no IP addresses.
- **The places you choose for alerts.** Telegram, Discord, Slack, Anthropic (for a Claude task), the app that subscribed, or your own server receive the alert message and your note, and handle it under their own policies. A subscribed app does not receive the note.
- **Exchanges.** We send the market query parameters needed to retrieve public data to the relevant exchange. The exchange sees the request coming from our servers, not from you.

Your assistant provider receives our tool results inside your conversation and handles that conversation under its own privacy policy.

## How long we keep it

We keep request and error logs for 14 days and analytics events for up to 12 months. Tool arguments are stored only as part of those analytics events and are kept for the same period.

For price alerts:

- Alerts end after 30 days in which you did not use your Alerts ID. The stored alerts, places and ID fingerprint are erased 90 days after its last use.
- When you delete an alert or a place, it stops at once, and its address and secrets are erased at once. The remaining record is erased after 30 days.
- The history of what fired and what was sent is kept for 30 days.
- Backups of the alerts database are kept for up to 16 days.

## Your choices

You can disconnect the plugin in your assistant's settings at any time; we then receive nothing more from you. Saved alerts go on until you delete them or they end. The local CCXT MCP server provides the same market data, runs on your own computer, and sends us nothing.

To delete everything about your alerts at once, ask your assistant to "show my alerts" and choose to delete everything in the panel. If your app shows no panel, ask it to delete each alert and each place. In Telegram, `/stop` disconnects the chat. Every alert message has a link that stops that alert.

To ask about your data or request access, correction, or deletion where applicable, email [info@ccxt.trade](mailto:info@ccxt.trade). The service has no accounts and the code that stands in for your address changes daily, so we generally cannot link records to a person. For alerts, we need your Alerts ID to find your data.

## Changes

We publish any change to this policy on this page and update the effective date above.

See also the [Terms of Service](MCP-Terms.md).
