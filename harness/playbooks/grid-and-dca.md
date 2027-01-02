# Grids of resting orders, and buying a fixed amount on a schedule

## DCA
Buy a fixed dollar amount every so often. Keep `state.lastBuy` and compare it with `ctx.now`. It is a way to build a position, not an edge. Metrics: `boughtUsd`, `averagePrice`, `nextInHours`.

## Grid
Place limit buys below the price and limit sells above it, spaced `stepPct` apart, between `low` and `high`.

- A grid earns `stepPct` minus two maker fees each time the price crosses back over a step. Keep the step at least three times the round-trip fee.
- It is a bet on a range. Below `low` you hold a falling coin, so set a price at which it cancels everything and stops. Say this to the user when they ask for a grid.
- On each tick compare the wanted orders with `openOrders`, then return only the differences: new ones in `orders` with `postOnly: true`, stale ones in `cancel`. At most 10 orders a tick.
- Metrics: `openBuys`, `openSells`, `roundTrips`, `inventoryUsd`.
