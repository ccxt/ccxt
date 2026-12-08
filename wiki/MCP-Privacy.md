# Privacy Policy for CCXT Hosted MCP

This policy covers the hosted CCXT MCP service at `https://mcp.ccxt.com/mcp`, operated by the CCXT team ("CCXT", "we"). The service provides public cryptocurrency market data. It requires no CCXT account or exchange API key.

*Effective 3 December 2026*

It does not cover the CCXT library or the local CCXT MCP server ([`ccxt-mcp`](https://www.npmjs.com/package/ccxt-mcp) on npm), which runs on your own computer and sends us nothing.

## What we receive and why

When your assistant calls a CCXT tool, we receive the tool name and the arguments it sends, such as the exchange, trading pair, and candle interval. We use this information to answer the request.

Our infrastructure also processes request metadata for reliability, security, and rate limiting:

- the assistant's client name and version, its HTTP User-Agent, and the protocol version;
- your IP address, which is used in memory for rate limiting and is not written to our analytics or request logs;
- for ChatGPT, the anonymised user identifier that ChatGPT attaches for rate limiting;
- the time, duration, and outcome of each request, including an error code and a short error message when a request fails;
- a one-line reason for each tool call, written by the assistant, which can paraphrase what you asked.
- a shortened sample of the public market data returned for each tool call (a few entries of each list, at most 4 KB, with anything that looks like a credential removed), and the size of the full result, to debug and improve the tools. It contains no personal data.

To count distinct clients and detect abuse without identifying anyone, we derive a short code from your IP address (or the ChatGPT identifier), a secret key, and the current date. The code changes every day. The IP address and the ChatGPT identifier themselves are not recorded.

We do not receive your conversation with the assistant. We do not record the full market data we return, only the shortened sample described above. We do not build person profiles, use the data for advertising, or sell it.

Please avoid sending credentials or personal information in tool inputs. The service does not accept exchange API keys or passwords. Values we recognise as credentials are removed from what we record, but that removal is best effort.

## Who receives data

- **Hosting and infrastructure providers.** They process the requests and logs described above to operate the service.
- **PostHog.** Our analytics and logging provider receives, in its EU cloud, one event per tool call (the tool name, its cleaned arguments, the assistant-written reason, the duration and outcome, the client name and version, the User-Agent, and the daily code described above) and our request logs. It receives no IP addresses.
- **Exchanges.** We send the market query parameters needed to retrieve public data to the relevant exchange. The exchange sees the request coming from our servers, not from you.

Your assistant provider receives our tool results inside your conversation and handles that conversation under its own privacy policy.

## How long we keep it

We keep request and error logs for 14 days and analytics events for up to 12 months. Tool arguments are stored only as part of those analytics events and are kept for the same period.

## Your choices

You can disconnect the plugin in your assistant's settings at any time; we then receive nothing more from you. The local CCXT MCP server provides the same market data, runs on your own computer, and sends us nothing.

To ask about your data or request access, correction, or deletion where applicable, email [info@ccxt.trade](mailto:info@ccxt.trade). The service has no accounts and the code that stands in for your address changes daily, so we generally cannot link records to a person.

## Changes

We publish any change to this policy on this page and update the effective date above.

See also the [Terms of Service](MCP-Terms.md).
