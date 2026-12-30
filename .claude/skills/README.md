# CCXT Usage Skills

This directory contains **seven language-specific skills** plus **CLI** and **MCP** skills to help developers **use CCXT** in their own projects. These skills provide comprehensive guides for installing CCXT, connecting to exchanges, fetching market data, placing orders, handling authentication, managing errors, and using both REST and WebSocket APIs.

## Available Skills

### 1. ccxt-typescript
TypeScript and JavaScript skill covering:
- Installation via npm
- REST API usage (Node.js and browser)
- WebSocket API (real-time data streaming)
- Both TypeScript and JavaScript examples
- Async/await patterns
- Error handling and rate limiting

**Invoke with:** `/ccxt-typescript`

### 2. ccxt-python
Python skill covering:
- Installation via pip
- Synchronous and asynchronous REST API
- WebSocket API (asyncio-based)
- Performance enhancements (orjson, coincurve)
- Error handling and rate limiting

**Invoke with:** `/ccxt-python`

### 3. ccxt-php
PHP skill covering:
- Installation via Composer
- Synchronous and asynchronous (ReactPHP) REST API
- WebSocket API
- Required PHP extensions
- Timezone configuration
- Error handling and rate limiting

**Invoke with:** `/ccxt-php`

### 4. ccxt-csharp
C# and .NET skill covering:
- Installation via NuGet
- REST API usage (.NET Standard 2.0+)
- WebSocket API
- PascalCase method naming conventions
- Error handling and rate limiting

**Invoke with:** `/ccxt-csharp`

### 5. ccxt-go
Go skill covering:
- Installation via go get
- REST API usage
- WebSocket API
- Error handling patterns
- Goroutines for concurrent operations
- Rate limiting

**Invoke with:** `/ccxt-go`

### 6. ccxt-java
Java skill covering:
- Installation via Gradle/Maven
- Typed subclass pattern (Binance extends BinanceCore)
- REST API with typed returns (Ticker, List\<Trade\>, OrderBook)
- WebSocket API (CompletableFuture-based)
- Exchange-specific implicit API methods
- Sync and async variants
- Error handling with CompletionException unwrapping
- Requires Java 21+ (virtual threads)

**Invoke with:** `/ccxt-java`

### 7. ccxt-rust
Rust skill covering:
- Installation via cargo (`ccxt`, `ccxt-pro`, `ccxt-prediction` crates)
- One struct per exchange (`ccxt::Binance`) with typed methods returning `Result<T, ExchangeError>`
- REST API with typed returns (Ticker, Vec\<Trade\>, OrderBook)
- WebSocket API (`ccxt_pro::Binance::watch_*`, one decoded update per call)
- `Config` / `Params` builders — no dynamic values at the call site
- Runtime setup (tokio, worker-thread stack size, panic hook)
- Error handling with the unified hierarchy (`ExchangeError::is`)
- Untyped escape hatch (`raw`, `Deref` to the base `Exchange`, `TypedExchange::call::<Value>`)

**Invoke with:** `/ccxt-rust`

### 8. ccxt-cli
Command-line interface skill covering:
- Installation via npm (`ccxt-cli` package)
- Calling any unified CCXT method from the terminal
- Argument rules (`undefined` placeholders, `--param`, ISO8601 auto-conversion)
- Authentication (env vars, config file, keys.json)
- Sandbox/testnet and demo modes
- Live WebSocket tickers/orderbooks and OHLCV charts
- Scripting with `--raw` JSON output

**Invoke with:** `/ccxt-cli`

### 9. ccxt-mcp
MCP server skill covering:
- Installing the official CCXT MCP server in Claude Desktop/Code, Cursor, VS Code and other MCP hosts
- Configuring named accounts and API keys (kept local, never seen by the model)
- Capability tiers and the trading safety rails
- Sandbox/testnet trading
- Driving the tools for market data, balances, orders and prediction markets

This is documentation *about* the MCP server, not the server itself.

**Invoke with:** `/ccxt-mcp`

## Exchange-Specific Skills

Seven skills each cover one exchange, in any language: `ccxt-binance`, `ccxt-bybit`, `ccxt-okx`, `ccxt-kucoin`, `ccxt-bitget`, `ccxt-hyperliquid` and `ccxt-gate`.

| Skill | Exchange | Notes |
|-------|----------|-------|
| **ccxt-binance** | Binance | spot, margin, USD-M and COIN-M futures, options; spot testnet and demo trading |
| **ccxt-bybit** | Bybit | V5 API; swap is the default market type; unified accounts; testnet and demo trading |
| **ccxt-okx** | OKX | key, secret and passphrase; demo trading through sandbox mode |
| **ccxt-kucoin** | KuCoin | key, secret and passphrase; spot, margin and futures; no sandbox |
| **ccxt-bitget** | Bitget | key, secret and passphrase; classic and unified accounts; demo trading |
| **ccxt-hyperliquid** | Hyperliquid | wallet address and private key; USDC-settled perpetuals and spot; testnet |
| **ccxt-gate** | Gate | market type and settle currency; unified accounts; testnet |

Each one has two parts:

- **Hand-written notes** at the top: connecting, symbols and market types, testnet or demo trading, and the gotchas specific to that exchange.
- **A generated reference** between the `BEGIN GENERATED REFERENCE` and `END GENERATED REFERENCE` markers: supported unified methods, timeframes, order features and the exchange-specific `params` of the main methods. It is built from `ts/src/<exchange>.ts` by `npm run generate-exchange-skills`; never edit it by hand. `npm run check-ai-docs` fails when it is out of date.

**Invoke with:** `/ccxt-binance`, `/ccxt-bybit`, `/ccxt-okx`, `/ccxt-kucoin`, `/ccxt-bitget`, `/ccxt-hyperliquid`, `/ccxt-gate`

To add an exchange, add its id to `EXCHANGES` in `build/generate-exchange-skills.ts`, run the generator (it scaffolds the file), write the notes above the marker, and add the skill to `EXCHANGE_SKILLS` in `install-skills.sh`.

## Common Features Across All Skills

Each skill includes:

✅ **Installation instructions** - Package manager commands
✅ **Quick start examples** - Minimal working code
✅ **REST API guide** - Standard HTTP operations (fetch_ticker, create_order, etc.)
✅ **WebSocket API guide** - Real-time data streaming (watch_ticker, watch_order_book, etc.)
✅ **Authentication** - Setting API keys securely
✅ **Error handling** - Exception hierarchy and retry patterns
✅ **Rate limiting** - Built-in and manual rate limiting
✅ **Common pitfalls** - Language-specific mistakes to avoid
✅ **Troubleshooting** - Solutions to common issues
✅ **Working examples** - Complete, runnable code samples

## REST vs WebSocket

| Feature | REST API | WebSocket API |
|---------|----------|---------------|
| **Use for** | One-time queries, placing orders | Real-time monitoring, live feeds |
| **Method prefix** | `fetch_*` / `Fetch*` | `watch_*` / `Watch*` |
| **Speed** | Slower (HTTP) | Faster (persistent connection) |
| **Rate limits** | Strict (1-2 req/sec) | More lenient |

## Installation

### Option 1: Using the Installation Script (Recommended)

```bash
# Interactive mode (choose which skills to install)
bash install-skills.sh

# Install all skills
bash install-skills.sh --all

# Install specific skills
bash install-skills.sh --typescript
bash install-skills.sh --python --go
bash install-skills.sh --rust
```

### Option 2: Manual Installation

Copy individual skill directories to `~/.claude/skills/` or `~/.opencode/skills/`:

```bash
# Copy every ccxt-* skill into each assistant's skills directory
for dir in ~/.claude/skills ~/.opencode/skills ~/skills ~/.gemini/skills; do
    mkdir -p "$dir"
    cp -r .claude/skills/ccxt-* "$dir/"
done
```

## Usage

Once installed, you can invoke skills in Claude Code or OpenCode:

```
/ccxt-python
/ccxt-typescript
/ccxt-php
/ccxt-csharp
/ccxt-go
/ccxt-java
/ccxt-rust
/ccxt-cli
/ccxt-mcp
```

Or simply ask questions:
- "How do I connect to Binance using CCXT in Python?"
- "Show me how to fetch a ticker in TypeScript"
- "How do I create a limit order in PHP?"
- "How do I watch live orderbook updates in Go?"
- "How do I stream trades over WebSocket in Rust?"

## Example Code Structure

Each skill includes working examples:

```
.claude/skills/ccxt-{language}/
├── SKILL.md                    # Main skill documentation
└── examples/
    ├── rest-basic.*           # Simple REST API example
    ├── websocket-ticker.*     # Live WebSocket ticker
    ├── authentication.*       # Using API keys
    ├── error-handling.*       # Exception handling
    └── advanced.*             # Advanced patterns
```

## Key Content Areas

### 1. Installation
- Package manager commands
- Dependencies and requirements
- Optional performance enhancements

### 2. Quick Start
- Minimal working examples
- Both REST and WebSocket

### 3. Exchange Instance Creation
- Public API (no authentication)
- Private API (with API keys)
- Rate limiting configuration

### 4. Common REST Operations
- Loading markets
- Fetching tickers, orderbooks, trades
- Creating orders (limit, market)
- Fetching balance, orders, trades
- Canceling orders

### 5. WebSocket Operations (Real-time)
- Watching tickers (live prices)
- Watching orderbooks (live depth)
- Watching trades (live trade stream)
- Watching orders (your orders, live)
- Watching balance (live updates)
- Managing connections

### 6. Authentication
- Setting API keys securely
- Using environment variables
- Testing authentication

### 7. Error Handling
- Exception hierarchy
- Specific error types
- Retry logic for network errors
- Order validation

### 8. Rate Limiting
- Built-in rate limiter
- Manual delays
- Best practices

### 9. Common Pitfalls
- Language-specific mistakes
- Wrong method usage
- Resource leaks
- Format errors

### 10. Troubleshooting
- Common error messages
- Solutions and fixes
- Debugging techniques

## Design Decisions

### Why Separate Skills Per Language?
1. **Focused content** - Developers typically work in one primary language
2. **Language-specific idioms** - Each language has unique patterns
3. **Easier maintenance** - Update one language without affecting others
4. **Better discoverability** - Clear skill names (`/ccxt-python` vs `/ccxt`)
5. **Cleaner invocation** - `/ccxt-typescript` is more specific than `/ccxt --language=typescript`

### Why TypeScript Instead of JavaScript?
- TypeScript is more modern and increasingly popular
- Covers both TypeScript and JavaScript (nearly identical syntax)
- Type safety helps prevent errors
- Examples shown in both TS and JS where helpful

### Content Sources
- **Manual.md** - REST API documentation
- **ccxt.pro.manual.md** - WebSocket API documentation
- **Generated abstract files** - Method signatures (binance.ts, binance.py, etc.)
- **Base exchange classes** - Common patterns across all exchanges
- **Examples directories** - Real-world usage patterns

## Contributing

To add or update skills:

1. Edit skill files in `.claude/skills/ccxt-{language}/`
2. Update examples in `examples/` subdirectories
3. Test the skill in Claude Code/OpenCode
4. Update this README if needed

## Learn More

- [CCXT Documentation](https://docs.ccxt.com/)
- [CCXT Pro Documentation](https://docs.ccxt.com/en/latest/ccxt.pro.html)
- [CCXT GitHub Repository](https://github.com/ccxt/ccxt)
- [Supported Exchanges](https://github.com/ccxt/ccxt#supported-cryptocurrency-exchange-markets)

## License

These skills are part of the CCXT project and follow the same license as CCXT.
