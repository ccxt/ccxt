# Format of hooks: code that runs by itself when something happens

A hook is for "every time X happens, do Y": log fills to a file, post them to Discord, block orders at night, put a stop on whatever gets bought. It costs no AI usage. Save it with `hook_save`.

Pick the right thing: a price level or news keyword is a watch (`watch_set`). Trading on market data every few seconds is a strategy. A hook reacts to what happens in the app.

It is plain JavaScript that defines `function onEvent(ctx)`. It has no network, timers or files of its own: it returns what it wants done. Each run must finish within 300 ms.

## Events

- `before_order`: before an order that opens something is sent. Never called for orders that close or protect. `ctx.order` has account, symbol, side, type, amount, price, valueUsd, `by` ("user", "agent" or "strategy") and source.
- `order_placed`, `order_filled`, `order_canceled`, `order_rejected`: `ctx.order`, also with id, status, opens (false when it closes or protects something), filled, average, feeUsd, reason, error. A market order gives both placed and filled.
- `position_opened`, `position_changed`, `position_closed`: `ctx.position` `{ account, symbol, before, amount, entry, price }`. Derivatives only, amounts negative for shorts. For spot use `order_filled`.
- `big_move`: `ctx.account`, `ctx.symbol`, `ctx.text`. A large move on something open.
- `alert`: `ctx.name`, `ctx.text`. An alert fired.
- `strategy_stopped`: `ctx.strategy` `{ id, name, status, error }`.
- `day_ended`: `ctx.day` `{ date, startUsd, equityUsd, changeUsd, orders, feesUsd }`, after local midnight.
- `app_started`, and `clock` every `everyMinutes`.

## ctx, for every event

`ctx.event`, `ctx.now` (ms), `ctx.hour` and `ctx.weekday` (local, Sunday is 0), `ctx.date`, `ctx.log(...)`, `ctx.state` (kept between runs, change it in place), `ctx.recentOrders` (the last 50), and `ctx.accounts[name]`: `{ exchange, env, equityUsd, dayStartUsd, usedTodayUsd, balances: { BTC: { free, total, usd } }, positions: { "BTC/USDT:USDT": { amount, entry, mark, unrealizedUsd } }, openOrders: [...] }`.

## Return value (every field is optional)

On `before_order` only:

```js
return { block: 'why' };   // the order is not sent
return { ask: 'why' };     // the user has to approve it first
```

It can only make things stricter. Limits, approvals and the halt switch stay as they are. If the code fails, the order is refused. Changes to `ctx.state` are not kept here, because one order can be checked twice: count on `order_placed` and read the count on `before_order`, in one hook with both events.

On all other events:

```js
return {
  notify: [{ level: 'info' | 'warn' | 'critical', text: '...' }],
  wake: 'what the AI should do',                       // costs the user AI usage
  files: [{ name: 'fills.csv', header: ['time', 'market'], row: ['...', '...'] }],   // or { name: 'notes.txt', line: '...' }, in the logs folder
  requests: [{ url: 'https://discord.com/api/webhooks/...', body: { content: '...' } }],   // POST with JSON
  mcp: [{ server: 'Sheets', tool: 'append_row', arguments: {} }],
  orders: [{ account: 'Paper OKX', symbol: 'BTC/USDT', side: 'sell', type: 'market', amount: 0.01, stopLossPrice: 48000 }],
};
```

- `requests` go only to the `hosts` in hook_save, `mcp` only to the "server/tool" entries in its `mcp`. Both ask the user once, when the hook is saved.
- `orders` need `closes: true`, and may only close or protect something that is held. To open trades by rule, write a strategy.
- The orders of a hook do not set off other hooks that send orders.
- After five failures in a row a hook is switched off, except one that checks orders.

The app already keeps `logs/trades.csv` and `logs/days.csv`, checks every new trade for a stop, and wakes you on fills. Do not build those again.

## Example: at most 5 new orders a day, none after 22:00

```js
function onEvent(ctx) {
  const s = ctx.state;
  if (s.date !== ctx.date) { s.date = ctx.date; s.count = 0; }
  if (ctx.event === 'order_placed') { if (ctx.order.opens) s.count++; return; }
  if (ctx.hour >= 22) return { block: 'no new trades after 22:00' };
  if (s.count >= 5) return { block: 'already 5 orders today' };
}
```
