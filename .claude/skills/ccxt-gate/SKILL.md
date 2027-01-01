---
name: ccxt-gate
description: Gate (spot, margin, perpetual swaps, delivery futures, options) through CCXT. Covers API keys, choosing the market type and settle currency, symbols and contract sizes, testnet, unified accounts, market-buy cost rules, supported unified methods, order features and Gate-specific params. Use when the user trades, reads market data or debugs errors on Gate through CCXT in any language.
---

# Gate with CCXT

Gate is one CCXT class, `gate` (the exchange formerly branded Gate.io), on API v4.

## Connect

```typescript
import ccxt from 'ccxt'

const exchange = new ccxt.gate({
  apiKey: process.env.GATE_API_KEY,
  secret: process.env.GATE_SECRET,
})
```

```python
import os
import ccxt

exchange = ccxt.gate({
    'apiKey': os.environ['GATE_API_KEY'],
    'secret': os.environ['GATE_SECRET'],
})
```

Public data needs no keys.

## Symbols and market types

| Market | Symbol |
|---|---|
| Spot | `BTC/USDT` |
| Linear perpetual | `BTC/USDT:USDT` |
| Inverse perpetual | `BTC/USD:BTC` |
| Delivery future, option | read the exact symbol from `exchange.markets` |

`options.defaultType` is not set. A call that takes a symbol routes by that symbol. A call without one needs the market type, and for contracts the settle currency:

```python
positions = exchange.fetch_positions(params={'type': 'swap', 'settle': 'usdt'})
balance = exchange.fetch_balance({'type': 'swap', 'settle': 'usdt'})
```

`settle` defaults to `usdt` for swaps and `btc` for delivery futures.

**Contract amounts are in contracts.** Multiply by `market['contractSize']` to get the base quantity.

## Testnet

`setSandboxMode(true)` switches to the Gate testnet, with testnet keys.

## Gotchas

- **Spot market buys need a price or a cost.** By default CCXT requires `price` on a market buy so it can compute the quote cost (`amount * price`). Either use `createMarketBuyOrderWithCost`, or set `params.createMarketBuyOrderRequiresPrice = false` and pass the cost as the amount.
- **Unified accounts.** CCXT detects a unified account and caches it in `options.unifiedAccount`; `fetchBalance` takes `params.unifiedAccount = true` to read the unified balance.
- **Timeframes are unusual:** there is a `10s` candle and a `7d` one, and no `3m`, `6h` or `12h` (see the list below).
- **`fetchTickers` without symbols needs a known type.** Pass `params.type`; an unsupported type throws `NotSupported`.

## How to use this skill

- This skill is about Gate specifically. For language syntax (async patterns, error classes, naming) use the matching language skill: `ccxt-typescript`, `ccxt-python`, `ccxt-php`, `ccxt-csharp`, `ccxt-go`, `ccxt-java` or `ccxt-rust`.
- Python and PHP use snake_case method names (`fetch_ohlcv`); `params` keys and `has` keys stay camelCase in every language.
- Resolve symbols from `exchange.markets` after `loadMarkets()` instead of building them by hand, and check `exchange.has` before calling a method.
- Prefer unified methods. Reach for `params` or the implicit API only for what the unified call does not cover.

<!-- BEGIN GENERATED REFERENCE: do not edit below this line, run `npm run generate-exchange-skills` -->

## Reference

Generated from `ts/src/gate.ts` and `ts/src/pro/gate.ts`. Check `exchange.has['<method>']` at runtime when in doubt: it is the same data.

### At a glance

| | |
|---|---|
| Exchange id | `gate` |
| Constructors | JS/TS `new ccxt.gate()`, Python `ccxt.gate()`, PHP `new \ccxt\gate()`, Go `ccxt.NewGate(config)`, Java `new Gate()` |
| WebSocket class | `ccxt.pro.gate` (Go: `ccxtpro.NewGate`) |
| Credentials | `apiKey`, `secret` |
| Market types | spot, margin, swap, future, option |
| `options.defaultType` | not set |
| Sandbox via `setSandboxMode(true)` | yes |
| Demo trading via `enableDemoTrading(true)` | no (do not call it: it does not throw, it leaves the instance without API URLs) |
| Built-in rate limit | one request per 50 ms, weighted per endpoint |
| CCXT docs (Markdown) | [unified API](https://docs.ccxt.com/docs/exchanges/gate.md), [implicit API](https://docs.ccxt.com/docs/exchanges/gate/implicit-api.md) |
| Exchange API docs | https://www.gate.com/docs/developers/apiv4/en |

### Supported unified methods

`has` is `true` for 118 methods and `'emulated'` for 3.

**WebSocket (CCXT Pro):** `cancelAllOrdersWs`, `cancelOrderWs`, `createLimitOrderWs`, `createMarketBuyOrderWithCostWs`, `createMarketOrderWs`, `createOrderWs`, `createOrdersWs`, `createPostOnlyOrderWs`, `createReduceOnlyOrderWs`, `createStopLimitOrderWs`, `createStopLossOrderWs`, `createStopOrderWs`, `createTakeProfitOrderWs`, `createTriggerOrderWs`, `editOrderWs`, `fetchClosedOrdersWs`, `fetchOpenOrdersWs`, `fetchOrderWs`, `unWatchBidsAsks`, `unWatchOHLCV`, `unWatchOrderBook`, `unWatchTicker`, `unWatchTickers`, `unWatchTrades`, `unWatchTradesForSymbols`, `watchBalance`, `watchBidsAsks`, `watchMyLiquidations`, `watchMyLiquidationsForSymbols`, `watchMyTrades`, `watchOHLCV`, `watchOrderBook`, `watchOrders`, `watchPositions`, `watchTicker`, `watchTickers`, `watchTrades`, `watchTradesForSymbols`

**Orders and trades:** `cancelAllOrders`, `cancelOrder`, `cancelOrders`, `cancelOrdersForSymbols`, `createLimitOrder`, `createMarketBuyOrderWithCost`, `createMarketOrder`, `createOrder`, `createOrders`, `createPostOnlyOrder`, `createReduceOnlyOrder`, `createStopLimitOrder`, `createStopLossOrder`, `createStopOrder`, `createTakeProfitOrder`, `createTriggerOrder`, `editOrder`, `editOrders`, `fetchCanceledAndClosedOrders`, `fetchCanceledOrders`, `fetchClosedOrders`, `fetchMyTrades`, `fetchOpenOrders`, `fetchOrder`, `fetchOrderBook`, `fetchOrderTrades`, `fetchOrdersByStatus`

**Derivatives:** `addMargin`, `closePosition`, `fetchFundingHistory`, `fetchFundingRate`, `fetchFundingRateHistory`, `fetchFundingRates`, `fetchGreeks`, `fetchIndexOHLCV`, `fetchLeverage`, `fetchLeverageTiers`, `fetchLeverages`, `fetchLiquidations`, `fetchMarkOHLCV`, `fetchMarketLeverageTiers`, `fetchMyLiquidations`, `fetchMySettlementHistory`, `fetchOpenInterestHistory`, `fetchOption`, `fetchOptionChain`, `fetchPosition`, `fetchPositions`, `fetchPositionsHistory`, `fetchSettlementHistory`, `fetchUnderlyingAssets`, `reduceMargin`, `setLeverage`, `setPositionMode`

**Margin and borrowing:** `borrowCrossMargin`, `borrowIsolatedMargin`, `fetchBorrowInterest`, `repayCrossMargin`, `repayIsolatedMargin`

**Account and funds:** `fetchBalance`, `fetchDepositAddress`, `fetchDepositAddressesByNetwork`, `fetchDepositWithdrawFees`, `fetchDeposits`, `fetchLedger`, `fetchNetworkDepositAddress`, `fetchTradingFee`, `fetchTradingFees`, `fetchTransactionFees`, `fetchWithdrawals`, `transfer`, `withdraw`

**Market data:** `fetchCurrencies`, `fetchL2OrderBook`, `fetchMarkets`, `fetchOHLCV`, `fetchTicker`, `fetchTickers`, `fetchTime`, `fetchTrades`

**Emulated** (built by CCXT from other endpoints, so it may cost extra requests or return less): `fetchCurrenciesWs`, `fetchDepositWithdrawFee`, `fetchPositionHistory`

**Not supported** (common methods that throw `NotSupported` here): `fetchOrders`, `setMarginMode`, `fetchOpenInterest`, `watchOrderBookForSymbols`

### Timeframes

`10s`, `1m`, `5m`, `15m`, `30m`, `1h`, `2h`, `4h`, `8h`, `1d`, `7d`, `1w`

### Order features

From the `features` block; read `exchange.features` for the full structure. A column describes what the adapter accepts for that market type, not which markets are listed.

| | spot | linear swap, inverse swap, linear future, inverse future |
|---|---|---|
| trigger orders (`triggerPrice`) | yes | yes |
| `stopLossPrice` / `takeProfitPrice` | yes / yes | yes / yes |
| attached `stopLoss` / `takeProfit` | no | no |
| `timeInForce` | IOC, FOK, PO, GTC | IOC, FOK, PO, GTC |
| trailing orders | no | no |
| hedged mode (`hedged`) | no | no |
| `marginMode` on the order | yes | no |
| self-trade prevention | yes | yes |
| iceberg | yes | yes |
| market buy by cost | yes | yes |
| market buy needs a price | yes | yes |
| batch orders, max per call | 40 | 10 |
| `fetchOHLCV` max candles | 1000 | 1999 |
| `fetchMyTrades` max rows | 1000 | 1000 |
| `fetchOpenOrders` max rows | 100 | 100 |
| `fetchClosedOrders` max rows | 100 | 1000 |

### Exchange-specific params

Keys accepted in the trailing `params` argument, as documented in the source. Methods without extra params are omitted.

#### fetchTickers

- `stock` (boolean): fetch stock quotes for the specified symbols

#### fetchTrades

- `until` (int): timestamp in ms of the latest trade to fetch
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `timeUnit` (string): set to 'microsecond' for additional futures trade timestamps in info.create_time_us

#### fetchOHLCV

- `price` (string): "mark" or "index" for mark price and index price candles
- `until` (int): timestamp in ms of the latest candle to fetch
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchFundingRateHistory

- `until` (int): timestamp in ms of the latest funding rate to fetch
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchBalance

- `type` (string): spot, margin, swap or future, if not provided this.options['defaultType'] is used
- `settle` (string): 'btc' or 'usdt' - settle currency for perpetual swap and future - default="usdt" for swap and "btc" for future
- `marginMode` (string): 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
- `symbol` (string): margin only - unified ccxt symbol
- `unifiedAccount` (boolean): default false, set to true for fetching the unified account balance
- `stock` (boolean): query the stock account

#### createOrder

- `triggerPrice` (float): The price at which a trigger order is triggered at
- `timeInForce` (string): "GTC", "IOC", or "PO"
- `stopLossPrice` (float): The price at which a stop loss order is triggered at
- `takeProfitPrice` (float): The price at which a take profit order is triggered at
- `marginMode` (string): 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
- `iceberg` (int): Amount to display for the iceberg order, Null or 0 for normal orders, Set to -1 to hide the order completely
- `text` (string): User defined information
- `account` (string): *spot and margin only* "spot", "margin" or "cross_margin"
- `auto_borrow` (bool): *margin only* Used in margin or cross margin trading to allow automatic loan of insufficient amount if balance is not enough
- `settle` (string): *contract only* Unified Currency Code for settle currency
- `reduceOnly` (bool): *contract only* Indicates if this order is to reduce the size of a position
- `close` (bool): *contract only* Set as true to close the position, with size set to 0
- `auto_size` (bool): *contract only* Set side to close dual-mode position, close_long closes the long side, while close_short the short one, size also needs to be set to 0
- `price_type` (int): *contract only* 0 latest deal price, 1 mark price, 2 index price
- `cost` (float): *spot market buy only* the quote quantity that can be used as an alternative for the amount
- `unifiedAccount` (bool): set to true for creating an order in the unified account
- `clientOrderId` (string): the clientOrderId of the order
- `trigger` (bool): require a trigger price for this order

#### createMarketBuyOrderWithCost

- `unifiedAccount` (bool): set to true for creating a unified account order

#### editOrder

- `trigger` (bool): amend a pending perpetual take-profit or stop-loss order
- `triggerPrice` (float): new trigger price for a perpetual trigger order
- `unifiedAccount` (bool): set to true for editing an order in a unified account

#### cancelOrder

- `trigger` (bool): True if the order to be cancelled is a trigger order
- `unifiedAccount` (bool): set to true for canceling unified account orders
- `stock` (boolean): select the stock account when no symbol is supplied

#### cancelAllOrders

- `unifiedAccount` (bool): set to true for canceling unified account orders
- `stock` (boolean): cancel all orders in the stock account when no symbol is supplied

#### fetchOrder

- `trigger` (bool): True if the order being fetched is a trigger order
- `marginMode` (string): 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
- `type` (string): 'spot', 'swap', or 'future', if not provided this.options['defaultMarginMode'] is used
- `settle` (string): 'btc' or 'usdt' - settle currency for perpetual swap and future - market settle currency is used if symbol !== undefined, default="usdt" for swap and "btc" for future
- `unifiedAccount` (bool): set to true for fetching a unified account order
- `stock` (boolean): select the stock account when no symbol is supplied

#### fetchOpenOrders

- `trigger` (bool): true for fetching trigger orders
- `type` (string): spot, margin, swap or future, if not provided this.options['defaultType'] is used
- `marginMode` (string): 'cross' or 'isolated' - marginMode for type='margin', if not provided this.options['defaultMarginMode'] is used
- `unifiedAccount` (bool): set to true for fetching unified account orders
- `stock` (boolean): query the stock account when no symbol is supplied

#### fetchClosedOrders

- `trigger` (bool): true for fetching trigger orders
- `type` (string): spot, swap or future, if not provided this.options['defaultType'] is used
- `marginMode` (string): 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
- `historical` (boolean): *swap only* true for using historical endpoint
- `unifiedAccount` (bool): set to true for fetching unified account orders
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `stock` (boolean): query the stock account when no symbol is supplied

#### fetchCanceledOrders

- `trigger` (bool): fetch trigger orders
- `until` (int): latest order timestamp in milliseconds
- `historical` (bool): use perpetual order history by time range
- `paginate` (bool): paginate results
- `stock` (boolean): query the stock account when no symbol is supplied

#### fetchCanceledAndClosedOrders

- `trigger` (bool): fetch trigger orders
- `until` (int): latest order timestamp in milliseconds
- `historical` (bool): use perpetual order history by time range
- `paginate` (bool): paginate results
- `stock` (boolean): query the stock account when no symbol is supplied

#### fetchMyTrades

- `marginMode` (string): 'cross' or 'isolated' - marginMode for margin trading if not provided this.options['defaultMarginMode'] is used
- `type` (string): 'spot', 'swap', or 'future', if not provided this.options['defaultMarginMode'] is used
- `until` (int): The latest timestamp, in ms, that fetched trades were made
- `page` (int): *spot only* Page number
- `order_id` (string): *spot only* Filter trades with specified order ID. symbol is also required if this field is present
- `order` (string): *contract only* Futures order ID, return related data only if specified
- `offset` (int): *contract only* list offset, starting from 0
- `last_id` (string): *contract only* specify list staring point using the id of last record in previous list-query results
- `count_total` (int): *contract only* whether to return total number matched, default to 0(no return)
- `unifiedAccount` (bool): set to true for fetching trades in a unified account
- `paginate` (bool): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [available parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)
- `timeUnit` (string): set to 'microsecond' for additional futures trade timestamps in info.create_time_us

#### fetchPositions

- `settle` (string): 'btc' or 'usdt' - settle currency for perpetual swap and future - default="usdt" for swap and "btc" for future
- `type` (string): swap, future or option, if not provided this.options['defaultType'] is used
- `stock` (boolean): query the stock account

#### setPositionMode

- `settle` (string): settle currency

#### transfer

- `symbol` (string): Unified market symbol *required for type == margin*

#### withdraw

- `tag` (string): memo / destination tag, required for currencies in options['withdrawTagRequiredCurrencies']

#### fetchDeposits

- `until` (int): end time in ms
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### fetchWithdrawals

- `until` (int): end time in ms
- `paginate` (boolean): default false, when true will automatically paginate by calling this endpoint multiple times. See in the docs all the [availble parameters](https://github.com/ccxt/ccxt/wiki/Manual#pagination-params)

#### watchOrders

- `type` (string): spot, margin, swap, future, or option. Required if listening to all symbols.
- `isInverse` (boolean): if future, listen to inverse or linear contracts
- `trigger` (boolean): set to true to watch trigger orders, spot.priceorders and futures.autoorders channels, see https://github.com/ccxt/ccxt/issues/27202
- `stop` (boolean): alias of params.trigger

### Implicit API

Every raw endpoint is also a method named `<api><Verb><Path>` (460 here), for example `publicCrossexGetRuleOpenCapacity`, `privateAccountPostDebitFee`. They take one `params` object and return the exchange's raw response. Use them only when no unified method covers the endpoint; the full list is in the [implicit API page](https://docs.ccxt.com/docs/exchanges/gate/implicit-api.md).

<!-- END GENERATED REFERENCE -->
