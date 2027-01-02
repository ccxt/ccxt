# Buying on one exchange and selling on another at the same moment

**Edge.** The same coin has two prices for a moment. You keep the gap minus both taker fees and the slippage on both books.

**Reality.** On large coins between large exchanges the gap is usually 0 to 5 bps, and two taker fees cost 15 to 40 bps at entry level. Expect the strategy to wait most of the time. Run `market_scan` with kind `arbitrage` first and tell the user what the net figure is now.

**Setup.** Each exchange needs its own account holding both sides already: dollars where you buy, the coin where you sell. Coins cannot be moved between exchanges fast enough. On paper, create accounts with starting balances of both, for example `{ "USDT": 5000, "BTC": 0.05 }`.

**Rules for the code**
- Use `book` inputs for every exchange and `fillPrice(levels, amount)`, never the last price.
- `netBps = (sellFill / buyFill - 1) * 10000 - feesBps`. Trade only when it is above `minNetBps` (start at 5).
- Size is the smallest of: `params.usd`, the dollars free on the buy side, the coins free on the sell side.
- Return both orders in one tick as limit orders at the worst price you accept, so a moving book cannot turn a gain into a loss. A limit order that does not fill completely leaves you exposed: check `openOrders` on the next tick, cancel, and report it.
- Wait at least 15 s between trades. Alert when one side runs out of inventory, because the strategy then only works in one direction.
- Metrics: `netBps`, `grossBps`, `buyOn`, `sellOn`, `trades`.

**Screen.** `arbitrage` widget wide at the top, `metric` with `netBps`, two `book` widgets, `portfolio`, `strategy`.

A backtest from candles says nothing about this strategy. Run it on paper for a few days.
