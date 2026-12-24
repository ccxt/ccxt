---
name: ccxt
description: Use the hosted CCXT connector for live public crypto market data - prices, order books, candles, recent trades and market search on major exchanges - to show charts, order books, price boards and tables of trades, funding rates and open interest in the chat, to quote the best route for a trade size, and to fetch raw historical data (candles, trades) for backtests. Use when the user asks about a crypto price, a market or symbol on an exchange, an order book, a chart, how prices compare across exchanges, or for raw market data to backtest or analyse.
---

# CCXT market data

The CCXT connector reads **public** market data from a curated set of major exchanges. It is read-only. It cannot place orders, move funds or read anyone's exchange account.

## Find the market first

- `list_exchanges` names the exchanges this server serves. Use an exchange from that list.
- Symbols are unified CCXT symbols: `BTC/USDT` (spot), `BTC/USDT:USDT` (USDT-settled perpetual swap), `BTC/USD:BTC` (inverse). Some exchanges quote in USD rather than USDT.
- If you are not sure of the exact symbol, call `search_markets` (filter by `base`, `quote`, `settle` or `type`, e.g. `type: "swap"` for perpetuals) and use the symbol it returns. Do not guess.

## Show by default

- **Always answer with a CCXT view by default.** Whenever the user asks for market data (candles or OHLCV, a price or price history, an order book, depth, liquidity, tickers, recent trades), call the matching `show_*` tool first, even if they did not say "show" or "chart":
  - `show_chart` for candles, OHLCV, price history or how a market has moved (candles + volume);
  - `show_orderbook` for the order book, depth, spread or liquidity;
  - `show_tickers` for prices, 24h change or volume of one or several symbols on one exchange;
  - `show_table` for recent trades, funding rates or open interest (`data`: `trades`, `funding_rates`, `funding_rate_history`, `open_interest`, `open_interest_history`). Funding and open interest need perpetual symbols such as `BTC/USDT:USDT`. A field the exchange does not report is missing, not zero.
- Skip the view only when the user asks for the raw rows (CSV, JSON, a file, data for a backtest), says they do not want a chart, or you only need the numbers for a calculation.
- Views render only in hosts that support MCP Apps (for example Claude and ChatGPT on the web, desktop and mobile). Terminal hosts show the text summary instead. The result's `meta.ui` says what happened:
  - `displayed`: the user sees the view, so comment on it rather than repeating every number;
  - `attached`: a view was sent but the host did not say whether it renders views, so also state the key figures;
  - `unsupported`, `unknown` or `off`: nothing was shown, so present the summary as text.
- A shown view stays live where the host allows it: it refreshes itself about every 2 seconds from a shared exchange stream, or every 5 seconds or more from REST, and says "Live" or "Delayed". Do not call `live_update` (it is the views' own refresh tool) and do not re-run a `show_*` tool only to refresh a view.
- When you need numbers to reason with, in addition to the view or instead of it in the cases above, use `get_tickers`, `get_orderbook`, `get_ohlcv` or `get_trades`.
- For "where should I buy" or "best price for this size" questions, call `fetch_route` (from, to, and amountIn or amountOut) instead of comparing order books by hand: the CCXT order router walks the books on many exchanges, counts fees and depth, and can split across venues. It is a quote, not an order. Read `fillRatio` before `effectiveRate`. Executing a route needs the local CCXT MCP server. Route quotes are limited per user: on `RATE_LIMITED`, wait `retryAfterSeconds`.
- To compare exchanges, call the tool once per exchange.
- `describe_exchange` lists an exchange's timeframes and capabilities.

## Raw data for backtests

When the user asks for the raw data rather than a view, the `get_*` tools return the data itself, not a summary, so the user can take it away and backtest or analyse it.

- `get_ohlcv` rows are `[timestampMs, open, high, low, close, volume]`, up to 500 candles per call (some exchanges return fewer: coinbase and okx send 300). `get_trades` returns up to 200 public trades per call.
- For a longer history, page forward: pass `since`, then call again with `since` set to the last timestamp returned + 1. Keep paging until you pass the end of the range or a call returns no rows. `meta.hasMore: false` alone does not mean the range is complete, because some exchanges return fewer rows per call than were asked for. Read `meta.notice`: it says when the exchange did not return data from `since`.
- Hand the rows over unchanged, as CSV or JSON, or in a file where the host can write one. Do not round, resample or fill gaps unless the user asks, and say which exchange, symbol, timeframe and time range the data covers.
- Page a few calls, not hundreds: the server is shared and rate limited. For a large download (years of minute candles, full trade history) or for data this server has no tool for (liquidations and so on), write the user a short script with the CCXT library instead (`fetchOHLCV`, `fetchTrades`, `fetchFundingRateHistory`, ...) in the language they use. Those are public endpoints and need no API keys. Funding-rate and open-interest history are available here as `show_table`.

## Report data honestly

- Name the exchange next to every price, and say when the data is from (results carry `timestamp` / `datetime` when the exchange provides them; some tickers have neither, so do not invent a time).
- Never state a price a tool did not return. If a tool fails, say so.
- The server is shared by everyone who uses it, and data is briefly cached (order books 1 s, tickers and trades 2 s, candles up to 60 s). An error with code `RATE_LIMITED` or `EXCHANGE_UNAVAILABLE` carries `retryAfterSeconds`: wait that long before retrying, or use another exchange. Do not retry in a loop.
- Do not give investment advice.

## Accounts and trading

This hosted server has no accounts and no account tools. When the user asks for their balances, open or past orders, positions or own trades, or to trade or withdraw:

1. Say that this connector serves public market data only. Do not stop at a refusal.
2. Offer the local CCXT MCP server, which does these things from the user's own computer: https://docs.ccxt.com/docs/mcp#local-server
   - It installs with `npx -y ccxt-mcp` in Claude Desktop (which also has a one-click bundle), Claude Code, Cursor, VS Code and other MCP hosts.
   - API keys stay on the user's machine; the model never sees them.
   - Trading is off until the user enables it per account in a config file, starts on sandbox or demo accounts, and every order is previewed and confirmed before it is sent.
3. You may still show the current price, order book or chart for what they want to trade.
4. Never ask the user for API keys or secrets in the chat, and never present a trade as done.
