# Trading Polymarket, Kalshi and similar: prices are probabilities

- Find outcomes with `prediction_search`. The `outcome` handle is the symbol everywhere else. A price of 0.62 means the market says 62%. A winning share pays 1, a losing one 0.
- Create a paper account with `exchange: "polymarket"` and `{ "USDC": 1000 }`.
- Books are thin. Use limit orders and check depth with `market_data` first.

**Ideas that hold up**
- *Both sides under 1.* Buying YES and NO for less than 1 in total, after fees, locks in the difference. Check this from the asks of both outcomes. It is rare and small.
- *Against the options market or spot.* For "BTC above X by date", compare the price with a simple volatility estimate. Say which assumptions you made.
- *Watching.* A `move` watch on an outcome is often a faster news signal than headlines.

**Tell the user** that money is locked until the event resolves, that rules decide the outcome rather than headlines, and that prediction markets are restricted in some countries.

**Screen.** `prediction` widget with the outcomes, `chart` or `book` for one outcome, `news` with the topic.
