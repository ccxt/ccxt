# Recording order books and backtesting on them: arbitrage, market making, anything about spreads

`strategy_backtest` uses candles and cannot judge spreads. `strategy_replay` uses what was really in the order book. It needs a recording, and the past cannot be recorded, so start recording as soon as the user talks about such a strategy.

## Order of work

1. `recording_start` for every market the strategy reads or trades. For arbitrage, the same symbol on each exchange. Both must be recorded at the same time.
2. Study before trading. Save a strategy with no accounts that returns metrics, such as the spread after both fees, and replay it. The result gives min, avg and max of each metric. If the edge is never above zero, tell the user and stop.
3. Write the strategy, replay it, read `rejections`, `slippageBps`, `skippedPct` and `warnings` before you look at the profit.
4. Try settings with `variants`. Few and meaningful: every try makes a lucky result more likely, and the app counts them.
5. When you have finished changing it, run `final: true` once and report that result. After it, the held-back data is used up, and the next final test needs newly recorded hours.
6. Then paper trade. A replay is still a simulation.

How much to record: an hour checks that the code works. A few days shows quiet and busy periods. Say which one you have.

## What the replay does

- The strategy sees the book as it arrived, up to 20 levels, in the same `ctx` as live. Candle inputs hold closed candles only.
- Orders and cancels arrive `delayMs` later (250 by default, 50 at least). For a user far from the exchange, try 500 as well. An edge that disappears with a little more delay is not one they can catch.
- Market orders walk the recorded sizes. One larger than the recorded depth is rejected. Size taken once is gone until the recording shows that level changing.
- Resting limit orders join the back of the queue at their price and fill from recorded trades. The queue model is careful, so real fills may be somewhat better, never count on it.
- Fees are the exchange's standard rates in the recording. Funding is paid when due. Perpetuals use 1x margin.
- A gap in a recording pauses the strategy.
- Stop losses, take profits, triggers and trailing stops work as live, alone or attached to an entry (`stopLoss`, `takeProfit`). They sit at the exchange, so they fire without the delay, when the middle of the book reaches their price. The fill is then whatever the book held, so a fast market fills them worse than their price.
- IOC, FOK and postOnly work. Leverage above 1, `hedged`, `icebergAmount`, GTD and `exchangeParams` stop the replay with an error.

## Starting balances

Default is 10,000 of the quote currency in each account. Arbitrage between two spot exchanges also needs the coin on the selling side: `start: { "Paper OKX": { "USDT": 5000, "BTC": 0.05 }, "Paper KuCoin": { "USDT": 5000, "BTC": 0.05 } }`.
`holdUsd` is what those balances would have made if left alone. Compare `profitUsd` with it: only the difference comes from the strategy.
