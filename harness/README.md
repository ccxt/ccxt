# CCXT Harness

A desktop app that runs on your computer. You type what you want into a text box, and an AI you choose builds a trading desk for it: charts and tables on screen, a strategy that runs by itself, alerts, and orders on 100+ exchanges and prediction markets through CCXT. It starts on paper accounts, with live prices and simulated money.

![An arbitrage desk running on paper accounts](docs/desk.png)

```bash
cd harness
npm install
npm start          # build and open the app
```

On the first message it asks which AI to use: Anthropic, OpenAI, OpenRouter, DeepSeek, Gemini, xAI, any OpenAI-compatible server, or a model on your own machine through Ollama or LM Studio. `npm run dist` builds an installer for the system you run it on.

## How it works

```
Window (sandboxed)  ──  Main process  ──  Engine process  ──  exchanges, AI provider, MCP servers
chat, widgets, panels   key vault, tray   CCXT, strategies, limits, AI loop
```

- **The AI is not in the trading loop.** It writes a strategy as code. The code runs every few seconds without the AI, costs no tokens, and behaves the same way in a backtest, on paper and live.
- **One door to the exchanges.** Orders from you, the AI, a strategy or a panel all go through `src/engine/orders.ts`, which checks the limits of the account. Orders that belong together are checked as a set before any is sent.
- **Desks run side by side.** Each has its own chat, layout, strategies and watches, and shows whether it is working, watching or needs you. Closing the window leaves strategies running; quit from the tray icon.
- **The screen is built by the AI.** It arranges 17 built-in widgets, writes its own panel in HTML, or restyles the whole app. A look that would make prices or approvals hard to read is refused.
- **It records order books and backtests on them.** You or the AI pick markets, and the app saves live books, trades and funding to files on your computer. A replay runs the same strategy code against them, with a delay, real depth, queue position and fees. The newest 30% is held back for one final test, and every try is counted, so the AI cannot fool itself or you.
- **Watches** (price, move, schedule, news keyword, MCP event) cost nothing until they fire. Then they alert you or wake the AI, up to the number of wakes an hour that you allow.

| Folder | Holds |
|---|---|
| `src/engine` | Market streams, brokers (paper and real), limits, strategy sandbox, backtest, recorder and replay, watches, news, MCP |
| `src/engine/agent` | AI providers, prompt, tools, conversation loop |
| `src/main` | Windows, encrypted key storage, sealed frames for panels |
| `src/ui` | Interface |
| `playbooks` | Instructions the AI reads when a task needs them. Your own go in the app's data folder |

## Safety

- **Keys** are encrypted by the operating system (Keychain, DPAPI or the Linux keyring). They go to the engine process and to the exchange. The AI, the window and strategy code never receive them. On a Linux desktop with no keyring they are kept in memory only, and the app says so. There is no withdraw or transfer function, but create keys without withdrawal permission anyway.
- **Real and testnet accounts start strict**: every AI or strategy order asks you, $25 an order, $250 a day, stop after a $25 loss. Only the Settings page can change this. No tool can.
- **Halt trading** stops every strategy, cancels open orders and declines pending approvals. The AI can halt. Only you can resume. Positions are left as they are.
- **Outside text** (news, MCP results, market titles) is marked as untrusted. Once a desk has read any, the AI's own real-money orders there ask you, even on automatic.
- **Strategy code** runs in QuickJS compiled to WebAssembly: no network, files or timers, with time and memory limits. Starting one on a real account shows you the code first.
- **Panels** run in a frame with no origin and no network. Every order from a panel asks you.
- **MCP servers** started by a command run with your permissions. Add only ones you trust.

## Tests

```bash
npm test             # offline: limits, approvals, sandbox, backtest, AI loop, MCP
npm run test:live    # engine against live public prices, with paper money
npm run test:record  # record live order books for 18 minutes, then backtest on them
npm run test:account # small orders on a demo or testnet account; see the top of the file
npm run test:app     # the real app, with a scripted model (Linux server: xvfb-run -a)
```

## Limits to know about

- OKX accounts from Europe are the exchange `myokx`, and trade USDC or EUR markets rather than USDT.
- Candle backtests rebuild order books from closes, so they say little about arbitrage and market making. Use recordings for those.
- Recordings start when you start them, and have gaps while the app is closed or the computer sleeps. They hold the best 20 price levels unless the AI asks for up to 50. The files follow [docs/recording-format.md](docs/recording-format.md), so data from other sources can be replayed too.
- Replays simulate market and limit orders. They ignore the effect of your own orders on other traders, use standard fees, and give perpetuals 1x margin.
- Paper trading has no queue position, no latency and no market impact, and limits perpetuals to 1x.
- The value of a real account is what CCXT's default `fetchBalance` and `fetchPositions` return. On exchanges with separate spot and futures wallets, the other wallet is not counted, so the daily loss stop does not see it.
- When the app restarts, strategies stay stopped until you start them.
- Two-exchange arbitrage needs money already on both exchanges. The app does not move funds.
