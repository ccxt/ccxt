# CCXT Harness

A desktop app that runs on your computer. You type what you want into a text box, and an AI you choose builds a trading workspace for it: charts and tables on screen, a strategy that runs by itself, alerts, and orders on 100+ exchanges and prediction markets through CCXT. It starts on paper accounts, with live prices and simulated money.

![An arbitrage workspace running on paper accounts](docs/desk.png)

```bash
cd harness
npm install
npm start          # build and open the app
```

On the first message it asks which AI to use: Anthropic, OpenAI, OpenRouter, DeepSeek, Gemini, xAI, any OpenAI-compatible server, or a model on your own machine through Ollama or LM Studio. For OpenRouter it lists the models with their prices, and suggests a few from cheap to strong. You can change the model later without entering the key again. `npm run dist` builds an installer for the system you run it on.

## How it works

![The window, the main process and the engine run on the user's computer. Only the engine reaches the exchanges, and every order passes one check of the limits.](docs/architecture.svg)

- **The AI is not in the trading loop.** It writes a strategy as code. The code runs every few seconds without the AI, costs no tokens, and behaves the same way in a backtest, on paper and live.
- **One door to the exchanges.** Orders from you, the AI, a strategy or a panel all go through `src/engine/orders.ts`, which checks the limits of the account. Orders that belong together are checked as a set before any is sent.
- **Workspaces run side by side.** Each has its own chat, layout, strategies and watches, and shows whether it is working, watching or needs you. Closing the window leaves strategies running; quit from the tray icon.
- **The screen is built by the AI.** It arranges 18 built-in widgets, writes its own panel in HTML, or restyles the whole app. A look that would make prices or approvals hard to read is refused. When a screen is ready the AI looks at it once: a picture of the workspace, without the chat and never while Settings or another dialog is open, plus a list of windows that are empty or cut off. The picture goes to the AI provider you chose. Models that cannot see pictures get the list.
- **You can rearrange the app itself.** Themes, layouts (sidebar, top bar, chat), shortcuts, workspaces and panels are plain files in `~/.config/ccxt-app`, with an `AGENTS.md` that explains them to any AI tool. Save a file and the app follows within two seconds; a broken one is refused, with the reason in `PROBLEMS.txt`. Settings, Look and layout has the same choices, and turns a theme, layout or workspace into one file that you can give to someone. Keys, accounts, limits and allowed websites are never in these files.
- **It records order books and backtests on them.** You or the AI pick markets, and the app saves live books, trades and funding to files on your computer. A replay runs the same strategy code against them, with a delay, real depth, queue position and fees. The newest 30% is held back for one final test, and every try is counted, so the AI cannot fool itself or you.
- **The journal** shows what was really made, after fees and funding, across all accounts: by market, by who traded (you, the AI or each strategy), by account, weekday and hour. Paper fills are written down as they happen. Exchange accounts are read from the exchange, 90 days back at first, so trades made before the app or outside it are included. What an exchange does not hand out is listed on the page. It is not a tax report.
- **The stress test** tells a good candle backtest from a lucky one. It compares the strategy with the same trades at random moments, counts every version that was tested on that market, and tries again with higher costs and nearby settings, in each part of the period, and next to simply holding. Passing is not a promise about the future.
- **Watches** (price, a drawing on the chart, move, schedule, news keyword, MCP event) cost nothing until they fire. Then they alert you or wake the AI, up to the number of wakes an hour that you allow.
- **Memory** is two short text files, one about you and one with lessons from its own trades and tests. Every chat reads them, the AI corrects them as it learns, and you can edit them in Settings. What it saves after reading news, files or connectors reaches other chats only once you say yes, so a stranger's text cannot plant instructions. Older chats can be searched.
- **Open orders and positions are watched by the app itself**, day and night, whether or not the AI set an alert. It wakes the AI, in the workspace that made the trade, when an order fills or is canceled, a position changes without an order from here, the price moves 3% (you choose) or half the margin of a position is gone. The AI acts by the plan and writes you what it did. Danger, and anything the AI cannot look at, reaches you directly. Fills of a strategy's own orders are left to the strategy.
- **Hooks** run by themselves when something happens, without the AI. Always on: the order limits, the watch on open trades, a check that every new trade has a stop, `logs/trades.csv` with every fill and `logs/days.csv` with every day. Ask the AI for your own, such as "after every fill post it to my Discord" or "no new orders after 22:00". They run in the same sandbox as strategies and can write a log, message you, wake the AI, post to a site you agreed to, or send an order that closes or protects something. One that runs before an order can only refuse it or ask you, never loosen a limit, and never touches orders that close or protect. See, switch off and delete them in Settings, Hooks.
- **Check-ins**: every 4 hours between 8:00 and 22:00 (you choose) the AI looks at positions, orders and strategies, also when no watch is set, and sends you a message if something is worth knowing. You hear from it at least once a day. While something is open it also looks at night, and then writes only if it is important. The app has to be running and the computer awake.
- **Long chats** are summarised when they fill the model's space, also in the middle of a task. The last messages are kept word for word, and a model that turns out to take less gets a shorter conversation instead of failing.

- **MCP connectors** give the AI more to read and do. A window can also show what one of their tools returns, such as a news feed, and refresh it every few minutes. Open them from the plus button in the chat box or in Settings. The same button attaches pictures, PDFs, CSV and text files.

## Orders and markets

Spot, margin, perpetuals, dated futures and options, wherever CCXT and the exchange offer them, with these orders:

| Order | Notes |
|---|---|
| Market, limit | With IOC, FOK, GTD, post-only, iceberg and reduce-only |
| Trigger, stop loss, take profit | At market or with a limit price. A stop and a target together act as one order: when one fills, the other goes |
| Trailing stop | By percent, or by price distance |
| Entry with its own stop and target | They are placed once the entry fills |

What an exchange supports differs per market. The app reads it from CCXT (`order_types`), the order form shows only what applies, and the AI looks it up first. Leverage is capped per account. Settings that only one exchange has can go through as extra parameters, and on real money those always ask you.

## Charts

The price chart works like the one in a trading terminal. Change the candle size, zoom, scroll back in time, switch between candles, bars, line, area and Heikin Ashi, use a log or percent scale, and add moving averages, Bollinger bands, VWAP, RSI, MACD, stochastic and ATR. Draw trend lines, levels, zones, channels, Fibonacci levels, long and short plans, time markers and notes, or measure a move. Drawings can be moved, colored, labeled and undone. Right-click a price to set an alert, place an order or ask the AI about it.

The AI works the same chart. With every message it gets your drawings with their exact prices, what you have on screen, what you selected and what you changed. It can draw, change the chart's settings and move it to a date. Select a drawing and choose "Alert me", or "Let the AI act" and say what it should do when the price gets there. A strategy can read your lines too (`ctx.drawings`), so it can trade them within seconds without waking the AI. "AI follows my drawing", under View, gives it a turn each time you change something. That is off at first, because every turn costs money.

## Your phone

Settings, Phone connects a Telegram bot that you create yourself. The app sends its alerts there, and asks for approvals with Approve and Decline buttons. It fetches the answers from Telegram, so nothing on your computer is open to the internet. The bot obeys one Telegram account, the one that sent the pairing code. An approval that nobody answers within 10 minutes is declined, also when the computer slept in between, and limits are checked again after you approve. The text of alerts and approvals passes through Telegram. Exchange keys do not.

| Folder | Holds |
|---|---|
| `src/engine` | Market streams, brokers (paper and real), limits, strategy sandbox, backtest, recorder and replay, watches, news, MCP, Telegram |
| `src/engine/agent` | AI providers, prompt, tools, conversation loop |
| `src/main` | Windows, encrypted key storage, sealed frames for panels |
| `src/ui` | Interface |
| `playbooks` | Instructions the AI reads when a task needs them. Your own go in the app's data folder |

## Safety

- **Keys** are encrypted by the operating system (Keychain, DPAPI or the Linux keyring). They go to the engine process and to the exchange. The AI, the window and strategy code never receive them. On a Linux desktop with no keyring they are kept in memory only, and the app says so. There is no withdraw or transfer function, but create keys without withdrawal permission anyway.
- **A total-loss stop**, off until you set an amount. Once an account has lost that much since the count began, on two complete readings in a row, the app closes all its contracts, sells the coins the app itself bought, cancels their orders, stops its strategies and refuses anything new, yours included, until you start the count again. It keeps trying after a restart, and tells you what it could not close. It cannot tell a withdrawal from a loss, so start the count again after moving money. It works only while the app runs, and a fast market can cost more than the amount you set. Not available yet for real prediction market accounts.
- **Real and testnet accounts start strict**: every AI or strategy order asks you, $25 an order, $250 a day, stop after a $25 loss. Only you can change this. The limits are kept in the same protected storage as the keys, so editing a file does not change them. When a limit refuses your order, the AI can open the window where you change it, but it cannot fill it in or save it.
- **Halt trading** stops every strategy, cancels open orders and declines pending approvals. Stop and target orders that protect a position stay. The AI can halt. Only you can resume. Positions are left as they are.
- **Outside text** (news, MCP results, market titles, files you attach) is marked as untrusted. Once a workspace has read any, the AI's own real-money orders there ask you, even on automatic.
- **Strategy code** runs in QuickJS compiled to WebAssembly: no network, files or timers, with time and memory limits. Starting one on a real account shows you the code first.
- **Panels** run in a frame of their own. Every order from a panel asks you. They have no internet access until you allow a site: when a panel needs one, such as `youtube.com` for a livestream, the app asks you, and the AI cannot add one by itself. Settings, Panels and websites has the list, and can block all sites or allow everything. An allowed site can receive what a panel shows, so allow only sites you trust. This computer and your home network are out of reach in every mode.
- **MCP servers** started by a command run with your permissions. Add only ones you trust.

## Proxies

Settings, Proxies takes HTTP and HTTPS proxies, with or without a user name and password. Choose one for all exchanges, another for a single account, and one for everything else: the AI, news, connectors, Telegram, updates and usage counts. Test tries a request and a live price on the exchanges you use.

- Requests and live streams of an exchange both go through its proxy. If the proxy stops working, they stop too. The app never goes around it.
- Exchange traffic stays encrypted between this app and the exchange, so the proxy sees which exchange you use but not your keys or orders.
- Passwords are encrypted with your keys. This computer and your home network are always reached directly, so a local AI model keeps working.
- Connectors that run as a program get the proxy as `HTTPS_PROXY`, password included. Whether they use it is up to them.
- SOCKS proxies are not supported. Interactive Brokers always connects directly, to its own gateway program on your computer.

## Which AI

An API key from Anthropic, OpenAI, OpenRouter and others, a model on your own computer, or your **ChatGPT plan**. The plan uses [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source), the flow OpenAI offers to open-source apps that run on the user's computer. The sign-in is encrypted like the other keys, and OpenAI lets the app use the plan but not read chats. OpenAI asks paid or hosted apps to apply first, so check that before charging for this app.

## Updates and counts

- **Updates.** The app looks for a new version every six hours, downloads it in the background, and installs it when you quit or press Restart to update. It never replaces itself while it runs. Each version is signed with a release key, and a copy refuses anything that key did not sign. The version before is kept in `updates` in the app's data folder. You can turn this off in Settings, General.
- **Counts.** On the first start the app asks whether it may count you. After a yes it sends one event when installed and one a day: a random number, the version, the system and the chip type. Nothing is sent before a yes, and a no deletes the number. See `usageEvent` in `src/engine/usage.ts`.

To release, open Actions, **Harness release**, Run workflow, and write what changed. It builds and tests the Mac, Windows and Linux installers, signs them with the release key, puts them on a release `harness-v<version>` and then points every installed copy at it. The release [harness-updates](https://github.com/pcriadoperez/ccxt/releases/tag/harness-updates) always holds the newest installers. The key is the secret `HARNESS_RELEASE_KEY` of the environment `harness-release`; let that environment run on `master` only, and ask for approval there if a release should wait for a person.

The same workflow builds the Android app once `harness/android` is in the repository. It has its own permanent key, because Android refuses an update signed with another one: the secrets `HARNESS_ANDROID_KEYSTORE` (base64) and `HARNESS_ANDROID_KEYSTORE_PASSWORD` of the same environment, and the SHA-256 of its certificate as `androidCertificate` in `release.json`. Until those exist, a release leaves Android out.

Without GitHub, an Apple silicon Mac that holds the key can release for Macs only. Raise `version` in `package.json`, commit, then:

```bash
npm run release -- build "What changed"   # tests, builds, signs. Publishes nothing
npm run release -- publish                # every Mac copy gets it
```

Apple silicon Macs, Windows (x64) and the Linux AppImage (x64) update themselves. A copy installed from the Linux .deb says when there is a new version and links to it. Use the .deb on Ubuntu, Debian and Mint: since version 23.10 Ubuntu keeps an AppImage from using the sandbox around its windows, and the .deb brings the permission for it. The app says so in Settings when that layer is missing. The installers are not signed with a paid certificate, so the first start needs one extra step: on a Mac, System Settings, Privacy & Security, Open Anyway; on Windows, More info, Run anyway. Updates skip this step.

## Tests

```bash
npm run test:xperp   # total-loss stop and X-Perps on an OKX Europe demo account, needs its key
npm test             # offline: limits, approvals, sandbox, backtest, AI loop, MCP, Telegram
npm run test:live    # engine against live public prices, with paper money
npm run test:panels  # what a panel can reach on the internet, with real sites
npm run test:record  # record live order books for 18 minutes, then backtest on them
npm run test:account # small orders on a demo or testnet account; see the top of the file
npm run test:update  # builds two versions and turns the first into the second
npm run test:app     # the real app, with a scripted model (Linux server: xvfb-run -a)
```

## Limits to know about

- OKX accounts from Europe are the exchange `myokx`, and trade USDC or EUR markets rather than USDT. Their contracts are X-Perps such as `BTC/USD:USD-310404`: they pay funding, settle in USD and allow up to 10x for private customers. A paper account needs USD to trade them. OKX only offers them to accounts it has approved for contracts. Placing one on a real or demo account is untested.
- Candle backtests rebuild order books from closes, so they say little about arbitrage and market making. Use recordings for those.
- Recordings start when you start them, and have gaps while the app is closed or the computer sleeps. They hold the best 20 price levels unless the AI asks for up to 50. The files follow [docs/recording-format.md](docs/recording-format.md), so data from other sources can be replayed too.
- Replays handle every order type in the table above, but not leverage, hedge mode, iceberg orders or expiry times. Stops fire on the middle of the recorded book. Replays ignore the effect of your own orders on other traders, use standard fees, and hold perpetuals at 1x.
- Paper trading has no queue position, no latency and no market impact. Liquidation uses one maintenance rate of 0.5%, where real exchanges use tiers.
- The value of a real account is what CCXT's default `fetchBalance` and `fetchPositions` return. On exchanges with separate spot and futures wallets, the other wallet is not counted, so the daily loss stop does not see it.
- On OKX spot, a buy that triggers at market is sized in money, and CCXT does not convert it. The app converts it, and refuses a trailing buy there.
- On a Mac, a build without an Apple Developer ID counts as a new app after each update, so macOS asks for the password once. Choose Always Allow.
- The journal uses average cost for each trader, so its split can differ from an exchange that uses first in, first out. Coins you sent in or held before have no known cost: selling them is listed as missing, not counted as profit.
- Some sites, such as Twitch and many news pages, refuse to be shown inside another app. Allowing them does not change that.
- When the app restarts, strategies stay stopped until you start them, unless you turn on Settings, General, Start running strategies again. The app keeps the computer awake while it is open, also with its window closed; Settings, General, Keep the computer awake turns that off. A closed laptop lid still puts it to sleep.
- OKX includes open profit in its balances, and the app takes it out so that it counts once. Other exchanges that do the same show open profit twice in the value of the account.
- Two-exchange arbitrage needs money already on both exchanges. The app does not move funds.
