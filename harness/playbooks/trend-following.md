# Riding moves with moving averages or breakouts

**Edge.** Large crypto moves have tended to continue. The strategy loses small amounts often and gains large amounts rarely.

**Expect** 30 to 45% winning trades and long flat periods. It loses steadily in a sideways market.

**Rules for the code**
- `candles` input, 1h or 4h. On shorter timeframes fees eat the edge.
- Decide on closed candles only: `ctx.data.x.slice(0, -1)` when running live.
- Entry: fast EMA above slow EMA (20/100), or a close above `highest(highs, 55)`.
- Exit: the opposite signal, or a stop `2.5 * atr(candles, 14)` below the highest close since entry, kept in `ctx.state`.
- Size by risk: `amount = equityUsd * riskPct / stopDistance`, with a cap in dollars.
- Metrics: `trend`, `stop`, `riskUsd`.

**Check.** Backtest 180 days or more. Compare with holding and look at the out-of-sample part. If it made money, run `strategy_stress`: it changes each setting by 20%, counts the versions tried, and says whether luck explains the result.
