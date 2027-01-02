# Format of strategy code: inputs, ctx, what onTick returns, helpers

A strategy is plain JavaScript that defines `function onTick(ctx)`. The app calls it every `everySeconds` with fresh data. It cannot use the network, timers, `require` or `Date.now()` for trading time (use `ctx.now`). Each call must finish within 400 ms.

## Inputs, declared in strategy_save

`{ id, kind, exchange, symbol, timeframe?, limit? }`. Each arrives as `ctx.data[id]`:

- `ticker`: `{ last, bid, ask, high, low, changePct, volumeUsd }`. Any field except `last` can be missing.
- `book`: `{ bids: [[price, amount], ...], asks: [[price, amount], ...] }`, best first, up to 50 levels.
- `candles`: oldest first, `[{ time, open, high, low, close, volume }]`. Live, the last one is still forming: use `c.slice(0, -1)` if you need closed candles only. In a backtest all are closed.
- `funding`: `{ rate, hours, annualPct, next, mark }`. Positive means longs pay shorts.

## ctx

- `ctx.now` in ms, `ctx.params` from strategy_save, `ctx.log(...)` for the strategy's log.
- `ctx.state`: an object that is kept between ticks and restarts. Change it in place.
- `ctx.drawings`: what is drawn on the charts of this strategy's input markets, by the user or by you: `[{ id, by, kind, label, exchange, symbol, lines }]`. `lines` holds prices at this moment: `{ level }`, `{ line }` for a trend line (it moves with time), `{ top, bottom }` for a zone or channel, `{ entry, stop, target }` for a plan, `{ "0.618": ... }` for Fibonacci. Find a drawing by `id`, and do nothing if it is missing: the user may have removed it. To act on a cross, remember in `ctx.state` which side the price was on and where the line was. If the line jumped since the last tick, the user moved it: start again from the new side instead of counting it as a cross. Empty in backtests, so give a fallback price in `params` if you want to backtest.
- `ctx.accounts[name]`: `{ exchange, equityUsd, balances: { BTC: { free, total } }, positions: { "BTC/USDT:USDT": { amount, entry, mark } }, openOrders: [{ id, symbol, side, type, amount, price, filled, triggerPrice?, stopLossPrice?, takeProfitPrice?, trailingPercent?, reduceOnly? }] }`. `amount` in positions is negative for shorts. An asset you do not hold is missing, so write `(a.balances.BTC?.free ?? 0)`.

Balances refresh a moment after an order. To avoid ordering twice, note the time in `ctx.state` and wait at least 15 s before the next order in that market.

## Return value (every field is optional)

```js
return {
  orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'buy', type: 'limit', amount: 0.01, price: 60000, reduceOnly: false, reason: 'why' }],
  cancel: ['order id'],
  alerts: [{ level: 'info' | 'warn' | 'critical', text: '...', wake: false }],
  metrics: { spreadBps: 4.2, signal: 'waiting' },
};
```

- `amount` is in coins on spot and in contracts on perpetuals, futures and options (`order_types` gives `contractSize`).
- An order can also carry `stopLoss: { triggerPrice, price? }` and `takeProfit: { triggerPrice, price? }`, which start once it fills and cancel each other; `triggerPrice` to wait for a price; `trailingPercent` or `trailingAmount`; `timeInForce: 'IOC' | 'FOK' | 'GTD'` with `expiresAt`; `postOnly`; `leverage` and `marginMode`. To protect something already held, send `stopLossPrice` or `takeProfitPrice` in the closing direction. Exchanges differ, so check `order_types` first. A stop at the exchange keeps working when the app is closed. A stop written in this code does not.
- Backtests replay stops, targets, triggers and trailing stops against each candle's high and low. When one candle touches both a stop and a target, it counts the stop.
- Orders returned together are checked together and sent at the same moment. Return both legs of a paired trade in one tick. If only one goes through, the app stops the strategy and wakes you.
- Always return metrics, even when doing nothing: they are how the user sees what the strategy is thinking. Numbers can be charted with the `metric` widget.
- `wake: true` starts an AI turn. Use it for decisions code cannot make.

## Helpers

Arrays are oldest first; each returns `null` when there is not enough data. `closes(candles)`, `sma(a, n)`, `ema(a, n)`, `rsi(a, n)`, `stdev(a, n)`, `bollinger(a, n, k)` gives `{ middle, upper, lower }`, `atr(candles, n)`, `highest(a, n)`, `lowest(a, n)`, `fillPrice(levels, amount)` gives the average price for a size or `null` if the book is too thin.

## Example

```js
function onTick(ctx) {
  const { params: p, state } = ctx;
  const c = closes(ctx.data.btc);
  const fast = ema(c, p.fast), slow = ema(c, p.slow);
  if (fast === null || slow === null) return { metrics: { signal: 'warming up' } };
  const account = ctx.accounts['Paper OKX'];
  const held = account.balances.BTC?.free ?? 0;
  const price = c[c.length - 1];
  const long = held * price > 10;
  const metrics = { gapPct: (fast / slow - 1) * 100, signal: fast > slow ? 'long' : 'flat' };
  if (ctx.now - (state.last ?? 0) < 15000) return { metrics };
  if (fast > slow && !long) {
    state.last = ctx.now;
    return { metrics, orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'buy', type: 'market', amount: p.usd / price, reason: 'fast average crossed above slow' }] };
  }
  if (fast < slow && long) {
    state.last = ctx.now;
    return { metrics, orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'sell', type: 'market', amount: held, reason: 'fast average crossed below slow' }] };
  }
  return { metrics };
}
```
