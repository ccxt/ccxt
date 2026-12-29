# Keeping a portfolio at target weights

**Purpose.** Holds a chosen mix, for example 50% BTC, 30% ETH, 20% USDT, by trimming what grew and adding to what shrank. It controls risk. It does not beat holding in a strong one-way market.

**Rules for the code**
- One `ticker` input per coin. Targets in `params.targets`, adding up to 1.
- Rebalance when any weight is more than `bandPct` (5) away from its target, at most once a day. Trading on every small move only pays fees.
- Send sells first and buys on a later tick, once the dollars are free.
- Skip trades below $10.
- Metrics: one weight per coin, `maxDriftPct`.

**Screen.** `portfolio`, `equity`, `metric` with the weights, `strategy`.
