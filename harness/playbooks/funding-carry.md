# Holding spot and shorting the perpetual to collect funding

**Edge.** Perpetual futures charge longs (when funding is positive) and pay shorts every few hours. Hold the coin, short the same amount of the perpetual, and price moves cancel out while you collect the payments.

**Costs.** Four taker fees for the round trip, about 0.2 to 0.4% of size. At 10% a year that takes 8 to 15 days to earn back, so do not enter for one high reading. Look at `funding` for several coins and exchanges with `market_scan`.

**Risks.** Funding can turn negative. The short can be liquidated in a fast rise if it has little margin, even though the spot side gained the same: keep margin well above the position's value. The perpetual can trade away from spot when you want to leave.

**Rules for the code**
- Inputs: `funding` and `book` for the perpetual, `book` for spot, on the same exchange.
- Perpetual amounts are in contracts. Check `contractSize` with `market_search`, and hedge so that coins held equals contracts times contract size.
- Enter when `annualPct` is above `enterPct` (15) for several checks in a row, tracked in `ctx.state`. Leave below `exitPct` (3).
- Return both legs in one tick. Close with `reduceOnly: true` on the perpetual.
- Rebalance when the two legs differ by more than 2%.
- Metrics: `annualPct`, `collectedUsd`, `hedgeGapPct`.
